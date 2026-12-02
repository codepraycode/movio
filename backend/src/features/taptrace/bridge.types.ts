import { DEVICE_CODE_PATTERN, type ConfigSource, type HardwareReport } from './devices.types';
import type { DeviceStatus } from '../../types';

// What arrives from a reader is untrusted input: everything is checked here before it
// gets near the database. No database or network code, so it is easy to test.

const TOPIC = /^movio\/taptrace\/([^/]+)\/(status|events)$/;
const PRINTABLE = /^[\x20-\x7e]+$/;
export const MAX_PAYLOAD_BYTES = 512;

export interface ReaderTopic {
    deviceCode: string;
    kind: 'status' | 'events';
}

/** The unit and message kind from a topic a reader publishes to, otherwise null. */
export function parseTopic(topic: string): ReaderTopic | null {
    const match = TOPIC.exec(topic);
    if (!match || !DEVICE_CODE_PATTERN.test(match[1])) return null;
    return { deviceCode: match[1], kind: match[2] as ReaderTopic['kind'] };
}

/**
 * One reader record, as sent by firmware 11_reader_queue:
 *   EVENT,uid,trip,lat,lng,sats,uptime_ms
 * e.g.  TAP,C137606A,1,7.288400,5.150500,9,123456
 *       LOCATION,,1,NOFIX,NOFIX,0,130000
 * CSV rather than JSON keeps each record small on 2G.
 */
export type ReaderEvent = 'TAP' | 'TRIP_START' | 'TRIP_END' | 'LOCATION';

export interface ReaderRecord {
    event: ReaderEvent;
    uid: string; // uppercase hex, empty for non-tap events
    lat: number | null; // null when the reader had no GPS fix
    lng: number | null;
    sats: number;
    uptimeMs: number;
}

const EVENTS: ReaderEvent[] = ['TAP', 'TRIP_START', 'TRIP_END', 'LOCATION'];

export function parseRecord(text: string): ReaderRecord | null {
    const parts = text.trim().split(',');
    if (parts.length !== 7) return null;
    const [event, uid, , latText, lngText, sats, uptime] = parts;
    if (!EVENTS.includes(event as ReaderEvent)) return null;
    if (event === 'TAP' && !/^[0-9A-F]{8,20}$/.test(uid)) return null;

    const lat = Number(latText);
    const lng = Number(lngText);
    const hasFix = latText !== 'NOFIX' && Number.isFinite(lat) && Number.isFinite(lng);

    return {
        event: event as ReaderEvent,
        uid,
        lat: hasFix ? lat : null,
        lng: hasFix ? lng : null,
        sats: Number(sats) || 0,
        uptimeMs: Number(uptime) || 0,
    };
}

/**
 * What a unit is told on  movio/taptrace/<code>/config  (retained, so it arrives on every
 * connect). Under 200 bytes: the plate is at most 20 characters.
 *   status  waiting | registered | removed ("waiting" is what the dashboard calls pending)
 *   ready   registered AND on an active vehicle AND that vehicle has a driver.
 *           Computed here every time, never stored.
 *   vehicle the plate, or null
 *   loc_s   seconds between location records
 */
export interface UnitConfig {
    v: 1;
    status: 'waiting' | 'registered' | 'removed';
    ready: boolean;
    vehicle: string | null;
    loc_s: number;
}

export const LOCATION_INTERVAL_S = 5;

const CONFIG_STATUS: Record<DeviceStatus, UnitConfig['status']> = {
    pending: 'waiting',
    registered: 'registered',
    removed: 'removed',
};

export function buildConfig(source: ConfigSource): UnitConfig {
    return {
        v: 1,
        status: CONFIG_STATUS[source.status],
        ready:
            source.status === 'registered' && source.vehicle_active === true && source.has_driver,
        vehicle: source.plate_number,
        loc_s: LOCATION_INTERVAL_S,
    };
}

export interface StatusMessage {
    id?: string; // optional; firmware 11 sends one. Not used now that `config` replaces `reply`
    report: HardwareReport;
}

/** A text value that fits its database column, otherwise undefined. */
function text(value: unknown, maxLength: number): string | undefined {
    return typeof value === 'string' && value.length <= maxLength && PRINTABLE.test(value)
        ? value
        : undefined;
}

/**
 * Hardware report a reader sends on .../status when it connects:
 *   {"mac":"AA:BB:CC:DD:EE:FF","imei":"…","iccid":"…","fw":"11.1"}
 * Every field is optional (plus an optional "id"), and a bad one is dropped.
 * Returns null if the payload isn't a JSON object.
 */
export function parseStatus(payload: string): StatusMessage | null {
    let data: unknown;
    try {
        data = JSON.parse(payload);
    } catch {
        return null;
    }
    if (typeof data !== 'object' || data === null || Array.isArray(data)) return null;

    const fields = data as Record<string, unknown>;
    return {
        id: text(fields.id, 32),
        report: {
            hardware_mac: text(fields.mac, 17),
            modem_imei: text(fields.imei, 20),
            sim_iccid: text(fields.iccid, 22),
            firmware_version: text(fields.fw, 20),
        },
    };
}
