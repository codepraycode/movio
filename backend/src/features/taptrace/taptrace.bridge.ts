import mqtt, { type MqttClient } from 'mqtt';
import { env } from '../../config/env.config';
import { logger } from '../../shared/utils/logger';
import { recordStatus } from './devices.service';
import { deviceCodeFromTopic, parseStatus } from './taptrace.messages';
import type { DeviceStatus } from '../../types';

// The backend's side of the MQTT channel to the readers (CLAUDE.md §9). So far it
// handles `status` only: how a unit announces itself and learns whether it may work.
//
// TODO: boarding, location and trip topics. Each of those handlers must refuse a unit
// whose status isn't 'registered'.

const STATUS_FILTER = 'movio/taptrace/+/status';

// What the reader is told. 'pending' reads better to a person as "waiting".
const REPLY_FOR: Record<DeviceStatus, 'waiting' | 'registered' | 'removed'> = {
    pending: 'waiting',
    registered: 'registered',
    removed: 'removed',
};

let client: MqttClient | undefined;

/** Tells a unit where it stands. `id` repeats the id of the message being answered. */
export function notifyUnit(deviceCode: string, status: DeviceStatus, id?: string): void {
    // With the bridge off there is nobody to tell; the unit asks again at its next status.
    client?.publish(
        `movio/taptrace/${deviceCode}/reply`,
        JSON.stringify({ id, result: REPLY_FOR[status] }),
        { qos: 1 }
    );
}

async function handleMessage(topic: string, payload: Buffer): Promise<void> {
    const deviceCode = deviceCodeFromTopic(topic);
    const message = parseStatus(payload);
    if (!deviceCode || !message) {
        logger.warn('MQTT message ignored (bad topic or payload): %s', topic);
        return;
    }

    const device = await recordStatus(deviceCode, message.report);
    notifyUnit(deviceCode, device.status, message.id);
}

/**
 * Connects to the broker. Without MQTT_BROKER_URL the bridge stays off and the rest of
 * the API works as before. ONLY ONE running backend may have it set: the broker drops
 * the older of two connections that share a client ID.
 */
export function startTapTraceBridge(): void {
    if (!env.MQTT_BROKER_URL) {
        logger.warn('MQTT_BROKER_URL is not set - TapTrace units cannot reach this backend.');
        return;
    }

    try {
        client = mqtt.connect(env.MQTT_BROKER_URL, {
            // Fixed ID + clean: false = the broker holds messages while we restart.
            clientId: 'movio-backend',
            clean: false,
            username: env.MQTT_USERNAME || undefined,
            password: env.MQTT_PASSWORD || undefined,
            reconnectPeriod: 5000,
        });
    } catch (err) {
        logger.error('TapTrace bridge not started: %s', (err as Error).message);
        return;
    }

    client.on('connect', () => {
        logger.info('TapTrace bridge connected to the MQTT broker');
        client?.subscribe(STATUS_FILTER, { qos: 1 }, (err, granted) => {
            // 128 = the broker refused the subscription (usually the token's ACL)
            if (err || granted?.some((g) => g.qos === 128)) {
                logger.error('TapTrace bridge could not subscribe to %s', STATUS_FILTER);
            }
        });
    });
    client.on('message', (topic, payload) => {
        // One bad message or a database hiccup must never take the server down.
        handleMessage(topic, payload).catch((err: Error) =>
            logger.error('MQTT message on %s failed: %s', topic, err.message)
        );
    });
    client.on('error', (err) => logger.error('TapTrace bridge: %s', err.message));
    client.on('offline', () => logger.warn('TapTrace bridge is offline, retrying'));
}

export function stopTapTraceBridge(): void {
    client?.end();
    client = undefined;
}
