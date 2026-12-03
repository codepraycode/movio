import { DEVICE_CODE_PATTERN, type ConfigSource, type HardwareReport } from './devices.types';
import type { DeviceStatus } from '../../types';
import { readinessOf } from './readiness';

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
 *   EVENT,uid,trip,lat,lng,sats,uptime_ms[,ts]
 * ts (8th field, firmware 12) = unix seconds from the network time, 0 if the reader
 * doesn't know it; firmware 11 sends 7 fields. e.g.  TAP,C137606A,1,7.288400,5.150500,9,123456
 *       LOCATION,,1,NOFIX,NOFIX,0,130000
 * CSV rather than JSON keeps each record small on 2G.
 */
export type ReaderEvent = 'TAP' | 'CARD' | 'TRIP_START' | 'TRIP_END' | 'LOCATION';

export interface ReaderRecord {
    event: ReaderEvent;
    uid: string; // uppercase hex, empty for non-tap events
    lat: number | null; // null when the reader had no GPS fix
    lng: number | null;
    sats: number;
    uptimeMs: number;
    ts: number; // the reader's own time, unix seconds; 0 = unknown
}

/** A reader's clock is trusted when it is at most this old / this far ahead of ours. */
export const MAX_RECORD_AGE_MS = 48 * 60 * 60 * 1000;
export const MAX_RECORD_AHEAD_MS = 2 * 60 * 1000;

/**
 * The time to store for a record: the reader's own time when it is sane, so records that
 * waited in its queue (no signal) keep the time they were made. Otherwise undefined,
 * meaning "use the server's time". `nowMs` is a parameter so it is easy to test.
 */
export function recordTime(ts: number, nowMs: number = Date.now()): Date | undefined {
    if (!(ts > 0)) return undefined;
    const ms = ts * 1000;
    if (nowMs - ms > MAX_RECORD_AGE_MS || ms - nowMs > MAX_RECORD_AHEAD_MS) return undefined;
    return new Date(ms);
}

const EVENTS: ReaderEvent[] = ['TAP', 'CARD', 'TRIP_START', 'TRIP_END', 'LOCATION'];

export function parseRecord(text: string): ReaderRecord | null {
    const parts = text.trim().split(',');
    if (parts.length !== 7 && parts.length !== 8) return null;
    const [event, uid, , latText, lngText, sats, uptime, tsText] = parts;
    const ts = Math.floor(Number(tsText));
    if (!EVENTS.includes(event as ReaderEvent)) return null;
    if ((event === 'TAP' || event === 'CARD') && !/^[0-9A-F]{8,20}$/.test(uid)) return null;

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
        ts: Number.isFinite(ts) && ts > 0 ? ts : 0, // missing (7 fields) or junk = unknown
    };
}

/**
 * What a unit is told on  movio/taptrace/<code>/config  (retained, so it arrives on every
 * connect). Under 200 bytes: the plate is at most 20 characters.
 *   status  waiting | registered | removed ("waiting" is what the dashboard calls pending)
 *   ready   registered AND on an active vehicle AND that vehicle has a driver
 *           (readiness.ts, the rule the dashboard and the trip gate use too).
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
        ready: readinessOf({
            status: source.status,
            hasVehicle: source.plate_number !== null,
            vehicleActive: source.vehicle_active === true,
            hasDriver: source.has_driver,
        }).ready,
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
