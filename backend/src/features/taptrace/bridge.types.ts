import type { HardwareReport } from './devices.types';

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
 * Hardware report a reader sends on .../status when it connects:
 *   {"mac":"AA:BB:CC:DD:EE:FF","imei":"…","iccid":"…","fw":"11.0"}
 * Lengths are checked against the column sizes; anything else is dropped.
 */
export function parseStatus(text: string): HardwareReport | null {
    let raw: unknown;
    try {
        raw = JSON.parse(text);
    } catch {
        return null;
    }
    if (typeof raw !== 'object' || raw === null) return null;
    const r = raw as Record<string, unknown>;
    const pick = (v: unknown, max: number) =>
        typeof v === 'string' && v.length > 0 && v.length <= max ? v : undefined;
    return {
        hardware_mac: pick(r.mac, 17),
        modem_imei: pick(r.imei, 20),
        sim_iccid: pick(r.iccid, 22),
        firmware_version: pick(r.fw, 20),
    };
}
