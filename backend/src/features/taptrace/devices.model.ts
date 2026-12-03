import { query } from '../../config/db';
import type { UnitHealth } from '../../types';
import type { ConfigSource, DeviceWithVehicle, FleetRow, HardwareIds } from './devices.types';

const SELECT_DEVICE = `
    SELECT d.*, v.plate_number, v.is_active AS vehicle_active,
           (v.assigned_driver_id IS NOT NULL) AS has_driver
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

/** Adds a unit as 'pending' if this code has never reached us. Otherwise does nothing. */
export async function insertDeviceIfNew(deviceCode: string): Promise<boolean> {
    const result = await query(
        `INSERT INTO taptrace_devices (device_code)
         VALUES ($1)
         ON CONFLICT (device_code) DO NOTHING`,
        [deviceCode]
    );
    return (result.rowCount ?? 0) > 0;
}

export interface DevicePatch {
    vehicle_id?: string | null;
    sim_number?: string | null;
}

// vehicle_id and sim_number may be set to NULL on purpose, so COALESCE can't be
// used for them: a flag says whether the caller sent the field at all.
const SET_DETAILS = `
    vehicle_id = CASE WHEN $2::boolean THEN $3::uuid ELSE vehicle_id END,
    sim_number = CASE WHEN $4::boolean THEN $5::varchar ELSE sim_number END
`;

function detailParams(deviceId: string, patch: DevicePatch): unknown[] {
    return [
        deviceId,
        patch.vehicle_id !== undefined,
        patch.vehicle_id ?? null,
        patch.sim_number !== undefined,
        patch.sim_number ?? null,
    ];
}

/** Lets a pending or removed unit in. False if it is already registered. */
export async function registerDevice(deviceId: string, patch: DevicePatch): Promise<boolean> {
    const result = await query(
        `UPDATE taptrace_devices SET
            status = 'registered',
            registered_at = now(),
            ${SET_DETAILS}
         WHERE device_id = $1 AND status <> 'registered'`,
        detailParams(deviceId, patch)
    );
    return (result.rowCount ?? 0) > 0;
}

/** Edits a registered unit. False if it isn't registered. */
export async function updateDevice(deviceId: string, patch: DevicePatch): Promise<boolean> {
    const result = await query(
        `UPDATE taptrace_devices SET ${SET_DETAILS}
         WHERE device_id = $1 AND status = 'registered'`,
        detailParams(deviceId, patch)
    );
    return (result.rowCount ?? 0) > 0;
}

/** Shuts a unit out and frees its vehicle. False if it was already removed. */
export async function removeDevice(deviceId: string): Promise<boolean> {
    const result = await query(
        `UPDATE taptrace_devices SET
            status = 'removed',
            vehicle_id = NULL,
            pending_hardware = NULL
         WHERE device_id = $1 AND status <> 'removed'`,
        [deviceId]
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

/** Stores the unit's latest health report. Also counts as hearing from it. */
export async function saveHealth(deviceId: string, health: UnitHealth): Promise<void> {
    await query(
        `UPDATE taptrace_devices SET health = $1, health_at = now(), last_seen = now()
         WHERE device_id = $2`,
        [JSON.stringify(health), deviceId]
    );
}

/** Called for every message a unit sends, so the dashboard shows when it was last heard from. */
export async function touchLastSeen(deviceId: string): Promise<void> {
    await query(`UPDATE taptrace_devices SET last_seen = now() WHERE device_id = $1`, [deviceId]);
}

/** What the unit's `config` message says, read fresh from the database. */
export async function findConfigSource(deviceCode: string): Promise<ConfigSource | undefined> {
    const result = await query<ConfigSource>(
        `SELECT d.status, v.plate_number, v.is_active AS vehicle_active,
                (v.assigned_driver_id IS NOT NULL) AS has_driver
         FROM taptrace_devices d
         LEFT JOIN vehicles v ON v.vehicle_id = d.vehicle_id
         WHERE d.device_code = $1`,
        [deviceCode]
    );
    return result.rows[0];
}

/** The registered unit fitted to a vehicle (there is at most one), if any. */
export async function findRegisteredDeviceCodeByVehicle(
    vehicleId: string
): Promise<string | undefined> {
    const result = await query<{ device_code: string }>(
        `SELECT device_code FROM taptrace_devices
         WHERE vehicle_id = $1 AND status = 'registered'`,
        [vehicleId]
    );
    return result.rows[0]?.device_code;
}

/**
 * Units the Control Room lists: registered, on an ACTIVE vehicle with a driver
 * (= ready), plus the same units while their vehicle is on a trip. A unit that
 * still needs a vehicle or a driver is not here: Fleet shows what it lacks.
 * The trip is the vehicle's active trip, whoever started it (reader or `yarn trips`).
 */
export async function listFleetUnits(): Promise<FleetRow[]> {
    const result = await query<FleetRow>(
        `SELECT
             d.device_id, d.device_code, d.last_seen, d.health_at,
             CASE WHEN t.trip_id IS NULL THEN 'ready' ELSE 'on_trip' END AS state,
             json_build_object(
                 'vehicle_id', v.vehicle_id, 'plate_number', v.plate_number,
                 'vehicle_type', v.vehicle_type
             ) AS vehicle,
             json_build_object(
                 'user_id', u.user_id, 'name', COALESCE(u.full_name, u.username)
             ) AS driver,
             t.trip_id,
             CASE WHEN lu.recorded_at IS NULL THEN NULL ELSE json_build_object(
                 'latitude', lu.latitude, 'longitude', lu.longitude,
                 'recorded_at', lu.recorded_at
             ) END AS last_position
         FROM taptrace_devices d
         JOIN vehicles v ON v.vehicle_id = d.vehicle_id AND v.is_active
         JOIN users u ON u.user_id = v.assigned_driver_id
         LEFT JOIN trips t ON t.vehicle_id = v.vehicle_id AND t.status = 'active'
         LEFT JOIN LATERAL (
             SELECT latitude, longitude, recorded_at
             FROM location_updates
             WHERE trip_id = t.trip_id
             ORDER BY recorded_at DESC
             LIMIT 1
         ) lu ON true
         WHERE d.status = 'registered'
         ORDER BY d.device_code`
    );
    return result.rows;
}
