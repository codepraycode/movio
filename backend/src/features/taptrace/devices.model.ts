import { query } from '../../config/db';
import type { DeviceWithVehicle, HardwareIds } from './devices.types';

const SELECT_DEVICE = `
    SELECT d.*, v.plate_number
    FROM taptrace_devices d
    LEFT JOIN vehicles v ON v.vehicle_id = d.vehicle_id
`;

export async function listDevices(): Promise<DeviceWithVehicle[]> {
    const result = await query<DeviceWithVehicle>(`${SELECT_DEVICE} ORDER BY d.device_code`);
    return result.rows;
}

export async function findDeviceById(deviceId: string): Promise<DeviceWithVehicle | undefined> {
    const result = await query<DeviceWithVehicle>(`${SELECT_DEVICE} WHERE d.device_id = $1`, [
        deviceId,
    ]);
    return result.rows[0];
}

export async function findDeviceByCode(deviceCode: string): Promise<DeviceWithVehicle | undefined> {
    const result = await query<DeviceWithVehicle>(`${SELECT_DEVICE} WHERE d.device_code = $1`, [
        deviceCode,
    ]);
    return result.rows[0];
}

export async function insertDevice(
    deviceCode: string,
    vehicleId: string | null,
    simNumber: string | null
): Promise<string> {
    const result = await query<{ device_id: string }>(
        `INSERT INTO taptrace_devices (device_code, vehicle_id, sim_number)
         VALUES ($1, $2, $3)
         RETURNING device_id`,
        [deviceCode, vehicleId, simNumber]
    );
    return result.rows[0].device_id;
}

export interface DevicePatch {
    vehicle_id?: string | null;
    sim_number?: string | null;
    is_active?: boolean;
}

export async function updateDevice(deviceId: string, patch: DevicePatch): Promise<boolean> {
    // vehicle_id and sim_number may be set to NULL on purpose, so COALESCE can't be
    // used for them: a flag says whether the caller sent the field at all.
    const result = await query(
        `UPDATE taptrace_devices SET
            vehicle_id = CASE WHEN $1::boolean THEN $2::uuid ELSE vehicle_id END,
            sim_number = CASE WHEN $3::boolean THEN $4::varchar ELSE sim_number END,
            is_active = COALESCE($5, is_active)
         WHERE device_id = $6`,
        [
            patch.vehicle_id !== undefined,
            patch.vehicle_id ?? null,
            patch.sim_number !== undefined,
            patch.sim_number ?? null,
            patch.is_active ?? null,
            deviceId,
        ]
    );
    return (result.rowCount ?? 0) > 0;
}

/** Stores what a reader said about itself and marks it as seen now. */
export async function saveHardwareReport(
    deviceId: string,
    saved: HardwareIds,
    pending: HardwareIds | null,
    firmwareVersion: string | null
): Promise<void> {
    await query(
        `UPDATE taptrace_devices SET
            hardware_mac = $1,
            modem_imei = $2,
            sim_iccid = $3,
            pending_hardware = $4,
            firmware_version = COALESCE($5, firmware_version),
            last_seen = now()
         WHERE device_id = $6`,
        [
            saved.hardware_mac ?? null,
            saved.modem_imei ?? null,
            saved.sim_iccid ?? null,
            pending ? JSON.stringify(pending) : null,
            firmwareVersion,
            deviceId,
        ]
    );
}

/** Replaces the saved IDs with the pending ones. False if nothing was pending. */
export async function acceptPendingHardware(deviceId: string): Promise<boolean> {
    const result = await query(
        `UPDATE taptrace_devices SET
            hardware_mac = COALESCE(pending_hardware->>'hardware_mac', hardware_mac),
            modem_imei = COALESCE(pending_hardware->>'modem_imei', modem_imei),
            sim_iccid = COALESCE(pending_hardware->>'sim_iccid', sim_iccid),
            pending_hardware = NULL
         WHERE device_id = $1 AND pending_hardware IS NOT NULL`,
        [deviceId]
    );
    return (result.rowCount ?? 0) > 0;
}

/** Called for every message a unit sends, so the dashboard shows when it was last heard from. */
export async function touchLastSeen(deviceId: string): Promise<void> {
    await query(`UPDATE taptrace_devices SET last_seen = now() WHERE device_id = $1`, [deviceId]);
}
