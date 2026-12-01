import { DatabaseError } from 'pg';
import * as devicesModel from './devices.model';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/utils/logger';
import { HARDWARE_FIELDS, ID_PATTERN } from './devices.types';
import type { DevicePatch } from './devices.model';
import type { DeviceWithVehicle, HardwareIds, HardwareReport } from './devices.types';

/** Turns database constraint errors into messages an admin can act on. */
function toAppError(err: unknown): unknown {
    if (!(err instanceof DatabaseError)) return err;

    if (err.code === '23505') {
        // unique_violation
        return err.constraint === 'taptrace_devices_one_active_per_vehicle'
            ? new ConflictError('That vehicle already has an active TapTrace unit')
            : new ConflictError('A TapTrace unit with this code already exists');
    }
    if (err.code === '23503') {
        // foreign_key_violation
        return new BadRequestError('vehicle_id does not reference an existing vehicle');
    }
    return err;
}

/** Loads one unit, or throws 404 (also for text that isn't an id at all). */
async function getDevice(deviceId: string): Promise<DeviceWithVehicle> {
    const device = ID_PATTERN.test(deviceId)
        ? await devicesModel.findDeviceById(deviceId)
        : undefined;
    if (!device) {
        throw new NotFoundError('TapTrace unit not found');
    }
    return device;
}

export async function listDevices(): Promise<DeviceWithVehicle[]> {
    return devicesModel.listDevices();
}

export async function registerDevice(
    deviceCode: string,
    vehicleId: string | null,
    simNumber: string | null
): Promise<DeviceWithVehicle> {
    try {
        const deviceId = await devicesModel.insertDevice(deviceCode, vehicleId, simNumber);
        return await getDevice(deviceId);
    } catch (err) {
        throw toAppError(err);
    }
}

export async function updateDevice(
    deviceId: string,
    patch: DevicePatch
): Promise<DeviceWithVehicle> {
    await getDevice(deviceId);
    try {
        await devicesModel.updateDevice(deviceId, patch);
    } catch (err) {
        throw toAppError(err);
    }
    return getDevice(deviceId);
}

export async function acceptHardware(deviceId: string): Promise<DeviceWithVehicle> {
    await getDevice(deviceId);
    const accepted = await devicesModel.acceptPendingHardware(deviceId);
    if (!accepted) {
        throw new ConflictError('This unit has no hardware change waiting to be accepted');
    }
    return getDevice(deviceId);
}

/**
 * Records what a reader reports about its own parts.
 *  - an ID we have never seen for this unit is saved (first connection);
 *  - an ID that differs from the saved one is only held as "pending", so a
 *    swapped board or SIM is visible until an admin accepts it;
 *  - an ID that matches again clears its pending entry;
 *  - an ID left out of the report changes nothing.
 * Returns null for an unknown or deactivated unit.
 *
 * TODO: not called yet. The MQTT bridge will call this for `status` messages
 * (CLAUDE.md §9, Phase 2); until then no unit reports its hardware. The bridge must
 * check value lengths against the column sizes before calling this.
 */
export async function recordHardwareReport(
    deviceCode: string,
    report: HardwareReport
): Promise<DeviceWithVehicle | null> {
    const device = await devicesModel.findDeviceByCode(deviceCode);
    if (!device || !device.is_active) {
        logger.warn('Hardware report ignored: unknown or inactive TapTrace "%s"', deviceCode);
        return null;
    }

    const saved: HardwareIds = {};
    const pending: HardwareIds = { ...device.pending_hardware };

    for (const field of HARDWARE_FIELDS) {
        const known = device[field] ?? undefined;
        // Upper case so that "aa:bb" and "AA:BB" count as the same address.
        const reported = report[field]?.trim().toUpperCase() || undefined;

        saved[field] = known ?? reported;
        if (!reported) continue;

        if (known && known !== reported) {
            pending[field] = reported;
        } else {
            delete pending[field];
        }
    }

    const hasPending = Object.keys(pending).length > 0;
    if (hasPending) {
        logger.warn(
            'TapTrace "%s" reports different hardware: %s',
            deviceCode,
            Object.keys(pending).join(', ')
        );
    }

    await devicesModel.saveHardwareReport(
        device.device_id,
        saved,
        hasPending ? pending : null,
        report.firmware_version ?? null
    );
    return getDevice(device.device_id);
}
