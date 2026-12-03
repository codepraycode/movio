import mqtt, { type MqttClient } from 'mqtt';
import type { Server } from 'socket.io';
import { env } from '../../config/env.config';
import { logger } from '../../shared/utils/logger';
import { authenticateBoarding } from '../boarding/boarding.service';
import { notifyBoarding } from '../push/push.service';
import { countOnboard } from '../boarding/boarding.model';
import { emitPassengerUpdate } from '../boarding/boarding.socket';
import { recordLocationUpdate } from '../tracking/tracking.service';
import { emitLocationUpdate } from '../tracking/tracking.socket';
import { findActiveTripRowById } from '../tracking/tracking.model';
import {
    findActiveTripByVehicle,
    findTripByVehicleAt,
    insertTrip,
    endTrip,
} from '../trips/trips.model';
import { emitTripStarted, emitTripEnded } from '../trips/trips.socket';
import { findVehicleWithDriverById } from '../vehicles/vehicles.model';
import {
    findConfigSource,
    findDeviceByCode,
    findRegisteredDeviceCodeByVehicle,
    saveHealth,
    touchLastSeen,
} from './devices.model';
import { recordStatus, toView } from './devices.service';
import { isOnline } from './online';
import { describeMissing } from './readiness';
import { endSessionOfDevice, recordEnrolTap } from '../cards/cards.service';
import { emitDeviceHealth } from './devices.socket';
import { recordDiag } from './commands.service';
import { noteBridgeMessage, setBridgeState } from './bridge-status';
import { getRepeatTapMs } from '../settings/settings.service';
import {
    MAX_PAYLOAD_BYTES,
    buildConfig,
    parseHealth,
    parseRecord,
    parseStatus,
    parseTopic,
    recordTime,
    type ReaderRecord,
} from './bridge.types';

/**
 * TapTrace -> backend bridge (CLAUDE.md §9).
 *
 * Each reader publishes one CSV line per event to  movio/taptrace/<device_code>/events
 * (firmware fw11_reader), and a JSON hardware report to .../status when it connects.
 * <device_code> is the unit's name, e.g. "taptrace-01". The flespi token the reader
 * logs in with only allows its own topics, so the code is read from the topic.
 *
 * Registration: a unit's first message adds it as 'pending'. Its records count only
 * after an admin registers it (Dashboard > TapTrace Units). The backend publishes
 * where the unit stands to .../config, RETAINED, so the unit gets it on every connect
 * even if the change happened while it was offline (firmware 11 doesn't listen yet).
 * Our own config/cmd/diag traffic comes back on the same wildcard subscription and is
 * ignored: parseTopic only accepts a unit's own topics (status, events, health, diag).
 *
 * The reader is deliberately naive: it reports every physical tap. Everything a tap
 * MEANS is decided here:
 *   - which trip it belongs to (the active trip of the device's vehicle),
 *   - a trip is a bucket of riders: one boarding (one credit) per ACCOUNT per trip, whatever
 *     card or phone it taps and however often (authenticateBoarding()),
 *   - quick repeat taps of the same card are dropped early (Settings > repeat-tap window),
 *   - the account's phones get the result as a push notification (push.service.ts).
 *
 * Trip start/end comes from the reader's button. The trip is opened for the
 * vehicle's assigned driver (no driver login on the bus), on its default route.
 */

const TOPIC_FILTER = 'movio/taptrace/+/+';

// A second tap of the same card on the same trip within the repeat-tap window is the
// same tap (the reader re-sends a card left on the lid, and people tap twice by habit).
// authenticateBoarding() would answer "already boarded" anyway; this saves the database
// work and stops a card resting on the lid from sending a push every second.
const lastTapAt = new Map<string, number>(); // key: trip_id + uid; value: the tap's record time (ms)

// A location older than this is saved but not pushed to live maps.
const LIVE_LOCATION_MS = 60_000;
let client: MqttClient | undefined;
// Messages are handled one at a time, in arrival order, so a TRIP_START is always
// processed before the TAP records that follow it.
let chain: Promise<void> = Promise.resolve();

/**
 * Tells a unit where it stands: publishes its `config`, retained, QoS 1. Call it after
 * anything that changes the answer: a status message, register / edit / remove, and a
 * change to its vehicle (driver assigned, plate changed, vehicle deactivated).
 * Never throws: a broker problem must not fail the admin's request.
 */
export async function publishConfig(deviceCode: string): Promise<void> {
    if (!client) return; // bridge off: nobody to tell
    try {
        const source = await findConfigSource(deviceCode);
        if (!source) return;
        client.publish(`movio/taptrace/${deviceCode}/config`, JSON.stringify(buildConfig(source)), {
            qos: 1,
            retain: true,
        });
    } catch (err) {
        logger.error(`TapTrace ${deviceCode}: config not published: ${(err as Error).message}`);
    }
}

/**
 * Sends a remote check to a unit on .../cmd (QoS 1, NOT retained: a command must never be
 * replayed to a unit that connects later). Rejects when the broker connection is down, so a
 * command is never left waiting in the client for a reconnect.
 */
export function publishCommand(deviceCode: string, text: string): Promise<void> {
    return new Promise((resolve, reject) => {
        if (!client?.connected) {
            reject(new Error('the MQTT bridge is not connected'));
            return;
        }
        client.publish(`movio/taptrace/${deviceCode}/cmd`, text, { qos: 1, retain: false }, (err) =>
            err ? reject(err) : resolve()
        );
    });
}

/** The unit fitted to this vehicle (if any) hears about a change to the vehicle. */
export async function publishConfigForVehicle(vehicleId: string): Promise<void> {
    try {
        const code = await findRegisteredDeviceCodeByVehicle(vehicleId);
        if (code) await publishConfig(code);
    } catch (err) {
        logger.error(`TapTrace config for vehicle ${vehicleId} not published: ${(err as Error).message}`);
    }
}

/**
 * Connects to the broker. ONLY ONE running backend may have MQTT_BROKER_URL set: the
 * broker drops the older of two connections that share a client ID.
 */
export function startTaptraceBridge(io: Server): void {
    if (!env.MQTT_BROKER_URL) {
        logger.warn('MQTT_BROKER_URL is not set - TapTrace units cannot reach this backend.');
        return;
    }

    try {
        client = mqtt.connect(env.MQTT_BROKER_URL, {
            username: env.MQTT_USERNAME || undefined,
            password: env.MQTT_PASSWORD || undefined,
            clientId: 'movio-backend', // fixed ID + clean:false = persistent session at flespi,
            clean: false, //               so records wait at the broker while we restart
            reconnectPeriod: 5000,
        });
    } catch (err) {
        logger.error(`TapTrace bridge not started: ${(err as Error).message}`);
        return;
    }

    setBridgeState('disconnected'); // until the broker answers
    client.on('connect', () => {
        setBridgeState('connected');
        logger.info('TapTrace bridge connected to the MQTT broker');
        client?.subscribe(TOPIC_FILTER, { qos: 1 }, (err, granted) => {
            // 128 = the broker refused the subscription (usually the token's ACL)
            if (err || granted?.some((g) => g.qos === 128)) {
                logger.error(`TapTrace bridge could not subscribe to ${TOPIC_FILTER}`);
            } else {
                logger.info(`TapTrace bridge subscribed to ${TOPIC_FILTER}`);
            }
        });
    });
    client.on('error', (err) => logger.error(`TapTrace bridge MQTT error: ${err.message}`));
    client.on('offline', () => logger.warn('TapTrace bridge offline - reconnecting'));
    client.on('close', () => setBridgeState('disconnected'));

    client.on('message', (topic, payload) => {
        if (parseTopic(topic)) noteBridgeMessage(); // from a unit, not our own config
        chain = chain
            .then(() => handleMessage(io, topic, payload))
            .catch((err) => {
                logger.error(`TapTrace record failed (${topic}): ${(err as Error).message}`);
            });
    });
}

export function stopTaptraceBridge(): Promise<void> {
    const closing = client;
    client = undefined;
    return new Promise((resolve) =>
        closing ? closing.end(false, {}, () => resolve()) : resolve()
    );
}

async function handleMessage(io: Server, topic: string, payload: Buffer): Promise<void> {
    // Not a reader's topic (our own config, an operator's cmd, diag lines arrive here
    // too): nothing to do.
    const source = parseTopic(topic);
    if (!source) return;
    const { deviceCode, kind } = source;

    if (payload.length > MAX_PAYLOAD_BYTES) {
        logger.warn(`TapTrace ${deviceCode}: ${kind} message too large - ignored`);
        return;
    }
    const text = payload.toString();

    if (kind === 'status') {
        const message = parseStatus(text);
        if (!message) {
            logger.warn(`TapTrace ${deviceCode}: unreadable status "${text}"`);
            return;
        }
        await recordStatus(deviceCode, message.report); // also updates last_seen
        await publishConfig(deviceCode);
        return;
    }

    if (kind === 'health') {
        await handleHealth(io, deviceCode, text);
        return;
    }

    if (kind === 'diag') {
        await recordDiag(io, deviceCode, text);
        return;
    }

    const record = parseRecord(text);
    if (!record) {
        logger.warn(`TapTrace ${deviceCode}: unreadable record "${text}"`);
        return;
    }

    // A unit whose status report got lost still "reaches home" with its first record.
    let device = await findDeviceByCode(deviceCode);
    if (!device) {
        device = await recordStatus(deviceCode, {});
        await publishConfig(deviceCode); // tell it it is waiting
    }
    const deviceId = device.device_id;
    await touchLastSeen(deviceId);
    if (device.status !== 'registered') {
        logger.warn(
            `TapTrace ${deviceCode}: ${device.status}, not registered - record ignored`
        );
        return;
    }

    // When the record was MADE. A record that waited in the reader's queue (no signal)
    // keeps its own time; without a sane reader time it gets the server's time.
    const at = recordTime(record.ts);
    if (record.ts > 0 && !at) {
        logger.warn(`TapTrace ${deviceCode}: reader time ${record.ts} is not credible - using server time`);
    }

    // A unit that an admin is reading cards on (Dashboard > Cards) counts its taps for
    // that screen instead of treating them as boardings. This needs no vehicle.
    if (record.event === 'TAP' || record.event === 'CARD') {
        const counted = await recordEnrolTap(
            io,
            { device_id: deviceId, device_code: deviceCode, vehicle_id: device.vehicle_id },
            record.event,
            record.uid,
            at
        );
        if (counted) return;
    }

    if (!device.vehicle_id) {
        logger.warn(
            `TapTrace ${deviceCode}: not assigned to a vehicle (Dashboard > Fleet) - record ignored`
        );
        return;
    }

    logger.info(`TapTrace ${deviceCode}: ${text}`);

    switch (record.event) {
        case 'TRIP_START': {
            if (await findActiveTripByVehicle(device.vehicle_id)) return; // already running (e.g. a repeated record)
            // Trips need a READY unit: registered, on an active vehicle with a driver.
            const { ready, missing } = toView(device);
            const vehicle = await findVehicleWithDriverById(device.vehicle_id);
            if (!ready || !vehicle?.assigned_driver_id) {
                logger.warn(
                    `TapTrace ${deviceCode}: needs ${describeMissing(missing)} (Dashboard > Fleet) - trip not started`
                );
                return;
            }
            const trip = await insertTrip(
                vehicle.assigned_driver_id,
                device.vehicle_id,
                vehicle.default_route_id,
                deviceId,
                at
            );
            const row = await findActiveTripRowById(trip.trip_id);
            if (row) emitTripStarted(io, row);
            logger.info(`TapTrace ${deviceCode}: trip ${trip.trip_id} started`);
            // Reading cards and carrying passengers don't mix: the trip ends the reading.
            await endSessionOfDevice(io, deviceId, 'trip_started');
            return;
        }

        case 'TRIP_END': {
            const activeTrip = await findActiveTripByVehicle(device.vehicle_id);
            if (!activeTrip) return;
            await endTrip(activeTrip.trip_id, at);
            emitTripEnded(io, activeTrip.trip_id);
            logger.info(`TapTrace ${deviceCode}: trip ${activeTrip.trip_id} ended`);
            return;
        }

        case 'LOCATION': {
            if (record.lat === null || record.lng === null) return;
            const trip = await findTripByVehicleAt(device.vehicle_id, at);
            if (!trip) return;
            const update = await recordLocationUpdate(trip.trip_id, record.lat, record.lng, at);
            // Stored always, but only drawn live when fresh: a burst of old positions
            // after a gap in coverage would make the map flicker through the past.
            if (!at || Date.now() - at.getTime() < LIVE_LOCATION_MS) emitLocationUpdate(io, update);
            return;
        }

        case 'CARD':
        case 'TAP': {
            // Charged to the trip that was running when the card was tapped. Any tap during
            // a trip is a boarding, even a CARD (firmware 12's card-reading mode): a trip
            // wins over card reading (engineer's rule, 3 Dec 2026).
            const trip = await findTripByVehicleAt(device.vehicle_id, at);
            if (!trip && record.event === 'CARD') {
                // Only sent while reading cards; with no session open there is nothing to count.
                logger.info(`TapTrace ${deviceCode}: card ${record.uid} outside a card-reading session - ignored`);
                return;
            }
            await handleTap(io, deviceCode, device.vehicle_id, trip?.trip_id, record, at);
            return;
        }
    }
}

/**
 * A unit's periodic health report. Stored for any unit we know (a waiting unit's health
 * tells an admin it is alive and working); an unknown unit is added as pending first,
 * the same as for a record. The admins' screens are told straight away.
 */
async function handleHealth(io: Server, deviceCode: string, text: string): Promise<void> {
    const health = parseHealth(text);
    if (!health) {
        logger.warn(`TapTrace ${deviceCode}: unreadable health "${text}"`);
        return;
    }
    let device = await findDeviceByCode(deviceCode);
    if (!device) {
        device = await recordStatus(deviceCode, {});
        await publishConfig(deviceCode); // tell it it is waiting
    }
    await saveHealth(device.device_id, health);
    const now = new Date();
    emitDeviceHealth(io, {
        device_id: device.device_id,
        device_code: deviceCode,
        health,
        health_at: now,
        last_seen: now,
        online: isOnline(now),
    });
}

async function handleTap(
    io: Server,
    deviceCode: string,
    vehicleId: string,
    tripId: string | undefined,
    record: ReaderRecord,
    at: Date | undefined
) {
    if (!tripId) {
        // Every boarding belongs to a trip. The tap is logged, not charged.
        logger.info(`TapTrace ${deviceCode}: tap ${record.uid} with no trip running at that time - not charged`);
        return;
    }

    const key = `${tripId}:${record.uid}`;
    const repeatMs = await getRepeatTapMs();
    // Record times, not arrival times: two taps that waited in the reader's queue and
    // arrive together are still 10 s apart, and a long gap in coverage doesn't make a
    // quick re-tap look like a new one.
    const now = at?.getTime() ?? Date.now();
    const last = lastTapAt.get(key);
    if (last !== undefined && Math.abs(now - last) < repeatMs) {
        logger.info(
            `TapTrace ${deviceCode}: repeat tap ${record.uid} within ${repeatMs / 1000} s - ignored`
        );
        return;
    }
    lastTapAt.set(key, now);

    const result = await authenticateBoarding(
        record.uid,
        tripId,
        record.lat ?? undefined,
        record.lng ?? undefined,
        at
    );
    if (result.action === 'tap_in') {
        // Only a new boarding changes the count.
        emitPassengerUpdate(io, {
            trip_id: tripId,
            passenger_count: await countOnboard(tripId),
            action: 'tap_in',
        });
    }
    logger.info(
        `TapTrace ${deviceCode}: ${record.uid} -> ${result.action ?? `refused (${result.reason})`}` +
            (result.student_name ? ` (${result.student_name})` : '')
    );

    // Tell the student's phone. Not awaited: a slow push must not hold up the next record.
    const plate = (await findVehicleWithDriverById(vehicleId))?.plate_number;
    void notifyBoarding(result, tripId, plate);

    // Keep the de-duplication map small: forget taps older than the window.
    if (lastTapAt.size > 500) {
        for (const [k, t] of lastTapAt) if (now - t > repeatMs) lastTapAt.delete(k);
    }
}
