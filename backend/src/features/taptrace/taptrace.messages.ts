import { DEVICE_CODE_PATTERN } from './devices.types';
import type { HardwareReport } from './devices.types';

// What arrives from a reader is untrusted input: everything is checked here before it
// gets near the database. No database or network code, so it is easy to test.

const STATUS_TOPIC = /^movio\/taptrace\/([^/]+)\/status$/;
const PRINTABLE = /^[\x20-\x7e]+$/;
const MAX_PAYLOAD_BYTES = 512;

export interface StatusMessage {
    id?: string; // echoed in the reply so the reader can match it
    report: HardwareReport;
}

/** The unit's code from a status topic, or null if the topic isn't one. */
export function deviceCodeFromTopic(topic: string): string | null {
    const code = STATUS_TOPIC.exec(topic)?.[1];
    return code && DEVICE_CODE_PATTERN.test(code) ? code : null;
}

/** A text value that fits its database column, otherwise undefined. */
function text(value: unknown, maxLength: number): string | undefined {
    return typeof value === 'string' && value.length <= maxLength && PRINTABLE.test(value)
        ? value
        : undefined;
}

/**
 * Parses `{"id","mac","imei","iccid","fw"}`. Every field is optional, and a bad one is
 * dropped. Returns null if the payload isn't a small JSON object.
 */
export function parseStatus(payload: Buffer): StatusMessage | null {
    if (payload.length > MAX_PAYLOAD_BYTES) return null;

    let data: unknown;
    try {
        data = JSON.parse(payload.toString('utf8'));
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
