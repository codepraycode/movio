import mqtt, { type MqttClient } from 'mqtt';
import type { Server } from 'socket.io';
import { env } from '../../config/env.config';
import { logger } from '../../shared/utils/logger';
import { authenticateBoarding } from '../boarding/boarding.service';
import { countOnboard } from '../boarding/boarding.model';
import { emitPassengerUpdate } from '../boarding/boarding.socket';
import { recordLocationUpdate } from '../tracking/tracking.service';
import { emitLocationUpdate } from '../tracking/tracking.socket';
import { findActiveTripRowById } from '../tracking/tracking.model';
import { findActiveTripByVehicle, insertTrip, endTrip } from '../trips/trips.model';
import { emitTripStarted, emitTripEnded } from '../trips/trips.socket';
import { findVehicleWithDriverById } from '../vehicles/vehicles.model';
import { findDeviceByCode, touchLastSeen } from './devices.model';
import { recordHardwareReport } from './devices.service';
import { parseRecord, parseStatus, type ReaderRecord } from './bridge.types';

/**
 * TapTrace -> backend bridge (CLAUDE.md §9).
 *
 * Each reader publishes one CSV line per event to  movio/taptrace/<device_code>/events
 * (firmware 11_reader_queue), and a JSON hardware report to .../status when it connects.
 * <device_code> is the unit's registered name, e.g. "taptrace-01". The flespi token
 * the reader logs in with only allows its own topics. The reader is deliberately naive: it
 * reports every physical tap. Everything a tap MEANS is decided here:
 *   - which trip it belongs to (the active trip of the device's vehicle),
 *   - quick repeat taps of the same card count once (REPEAT_TAP_MS),
 *   - tap-in / tap-out / refused, via the existing authenticateBoarding().
 *
 * Trip start/end comes from the reader's button. The trip is opened for the
 * vehicle's assigned driver (no driver login on the bus).
 */

const TOPIC_FILTER = 'movio/taptrace/+/+';
// A second tap of the same card on the same trip within this window is treated as the
// same tap (the reader re-sends a card left on the lid, and people tap twice by habit).
// Without this, authenticateBoarding() would toggle the student straight back off.
const REPEAT_TAP_MS = 30_000;

const lastTapAt = new Map<string, number>(); // key: trip_id + uid
let client: MqttClient | undefined;
// Messages are handled one at a time, in arrival order, so a TRIP_START is always
// processed before the TAP records that follow it.
let chain: Promise<void> = Promise.resolve();

export function startTaptraceBridge(io: Server): void {
    if (!env.MQTT_BROKER_URL) {
        logger.warn('MQTT_BROKER_URL is not set - TapTrace bridge is off (REST device endpoints still work).');
        return;
    }

    client = mqtt.connect(env.MQTT_BROKER_URL, {
        username: env.MQTT_USERNAME,
        password: env.MQTT_PASSWORD || '',
        clientId: 'movio-backend', // fixed ID + clean:false = persistent session at flespi,
        clean: false, //               so records wait at the broker while we restart
        reconnectPeriod: 5000,
    });

    client.on('connect', () => {
        logger.info(`TapTrace bridge connected to ${env.MQTT_BROKER_URL}`);
        client!.subscribe(TOPIC_FILTER, { qos: 1 }, (err) => {
            if (err) logger.error(`TapTrace bridge subscribe failed: ${err.message}`);
            else logger.info(`TapTrace bridge subscribed to ${TOPIC_FILTER}`);
        });
    });
    client.on('error', (err) => logger.error(`TapTrace bridge MQTT error: ${err.message}`));
    client.on('offline', () => logger.warn('TapTrace bridge offline - reconnecting'));

    client.on('message', (topic, payload) => {
        chain = chain
            .then(() => handleMessage(io, topic, payload.toString()))
            .catch((err) => {
                logger.error(`TapTrace record failed (${topic}): ${(err as Error).message}`);
            });
    });
}

export function stopTaptraceBridge(): Promise<void> {
    return new Promise((resolve) => (client ? client.end(false, {}, () => resolve()) : resolve()));
}

async function handleMessage(io: Server, topic: string, text: string): Promise<void> {
    const [, , deviceCode, kind] = topic.split('/');

    if (kind === 'status') {
        const report = parseStatus(text);
        if (report) await recordHardwareReport(deviceCode, report); // also updates last_seen
        else logger.warn(`TapTrace ${deviceCode}: unreadable status "${text}"`);
        return;
    }
    if (kind !== 'events') return;

    const record = parseRecord(text);
    if (!record) {
        logger.warn(`TapTrace ${deviceCode}: unreadable record "${text}"`);
        return;
    }

    const device = await findDeviceByCode(deviceCode);
    if (!device || !device.is_active) {
        logger.warn(`TapTrace ${deviceCode}: not a registered active unit - record ignored`);
        return;
    }
    const deviceId = device.device_id;
    await touchLastSeen(deviceId);
    if (!device.vehicle_id) {
        logger.warn(`TapTrace ${deviceCode}: not assigned to a vehicle (Dashboard > TapTrace Units) - record ignored`);
        return;
    }

    logger.info(`TapTrace ${deviceCode}: ${text}`);
    const activeTrip = await findActiveTripByVehicle(device.vehicle_id);

    switch (record.event) {
        case 'TRIP_START': {
            if (activeTrip) return; // already running (e.g. a repeated record) - nothing to do
            const vehicle = await findVehicleWithDriverById(device.vehicle_id);
            if (!vehicle?.assigned_driver_id) {
                logger.warn(`TapTrace ${deviceCode}: vehicle has no assigned driver (Dashboard > Driver Assignment) - trip not started`);
                return;
            }
            const trip = await insertTrip(vehicle.assigned_driver_id, device.vehicle_id, null, deviceId);
            const row = await findActiveTripRowById(trip.trip_id);
            if (row) emitTripStarted(io, row);
            logger.info(`TapTrace ${deviceCode}: trip ${trip.trip_id} started`);
            return;
        }

        case 'TRIP_END': {
            if (!activeTrip) return;
            await endTrip(activeTrip.trip_id);
            emitTripEnded(io, activeTrip.trip_id);
            logger.info(`TapTrace ${deviceCode}: trip ${activeTrip.trip_id} ended`);
            return;
        }

        case 'LOCATION': {
            if (!activeTrip || record.lat === null || record.lng === null) return;
            const update = await recordLocationUpdate(activeTrip.trip_id, record.lat, record.lng);
            emitLocationUpdate(io, update);
            return;
        }

        case 'TAP': {
            await handleTap(io, deviceCode, activeTrip?.trip_id, record);
            return;
        }
    }
}

async function handleTap(io: Server, deviceCode: string, tripId: string | undefined, record: ReaderRecord) {
    if (!tripId) {
        // Every boarding belongs to a trip. The tap is logged, not charged.
        logger.info(`TapTrace ${deviceCode}: tap ${record.uid} with no active trip - not charged`);
        return;
    }

    const key = `${tripId}:${record.uid}`;
    const now = Date.now();
    const last = lastTapAt.get(key);
    if (last !== undefined && now - last < REPEAT_TAP_MS) {
        logger.info(`TapTrace ${deviceCode}: repeat tap ${record.uid} within ${REPEAT_TAP_MS / 1000} s - ignored`);
        return;
    }
    lastTapAt.set(key, now);

    const result = await authenticateBoarding(record.uid, tripId, record.lat ?? undefined, record.lng ?? undefined);
    if (result.success && result.action) {
        emitPassengerUpdate(io, {
            trip_id: tripId,
            passenger_count: await countOnboard(tripId),
            action: result.action,
            student_name: result.student_name,
        });
        logger.info(`TapTrace ${deviceCode}: ${record.uid} -> ${result.action} (${result.student_name})`);
    } else {
        logger.info(`TapTrace ${deviceCode}: ${record.uid} -> refused (${result.reason})`);
    }

    // Keep the de-duplication map small: forget taps older than the window.
    if (lastTapAt.size > 500) {
        for (const [k, t] of lastTapAt) if (now - t > REPEAT_TAP_MS) lastTapAt.delete(k);
    }
}
