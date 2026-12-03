import { DatabaseError } from 'pg';
import * as devicesModel from './devices.model';
import { BadRequestError, ConflictError, NotFoundError } from '../../shared/errors';
import { logger } from '../../shared/utils/logger';
import { HARDWARE_FIELDS, ID_PATTERN } from './devices.types';
import type { DevicePatch } from './devices.model';
import type {
    DeviceView,
    DeviceWithVehicle,
    FleetUnit,
    HardwareIds,
    HardwareReport,
} from './devices.types';
import { isOnline } from './online';
import { readinessOf } from './readiness';

/** Turns database constraint errors into messages an admin can act on. */
function toAppError(err: unknown): unknown {
    if (!(err instanceof DatabaseError)) return err;

    if (err.code === '23505') {
        // unique_violation: the only unique value an admin can set is the vehicle
        return new ConflictError('That vehicle already has a registered TapTrace unit');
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

/** Adds `ready`, `missing` and `online`, worked out from the row as it is now. */
export function toView(device: DeviceWithVehicle): DeviceView {
    return {
        ...device,
        online: isOnline(device.last_seen),
        ...readinessOf({
            status: device.status,
            hasVehicle: device.vehicle_id !== null,
            vehicleActive: device.vehicle_active === true,
            hasDriver: device.has_driver,
        }),
    };
}

export async function listFleet(): Promise<FleetUnit[]> {
    return (await devicesModel.listFleetUnits()).map((unit) => ({
        ...unit,
        online: isOnline(unit.last_seen),
    }));
}

export async function listDevices(): Promise<DeviceView[]> {
    return (await devicesModel.listDevices()).map(toView);
}

export async function registerDevice(
    deviceId: string,
    patch: DevicePatch
): Promise<DeviceView> {
    await getDevice(deviceId);
    let registered: boolean;
    try {
        registered = await devicesModel.registerDevice(deviceId, patch);
    } catch (err) {
        throw toAppError(err);
    }
    if (!registered) {
        throw new ConflictError('This unit is already registered');
    }
    return toView(await getDevice(deviceId));
}

export async function updateDevice(
    deviceId: string,
    patch: DevicePatch
): Promise<DeviceView> {
    await getDevice(deviceId);
    let updated: boolean;
    try {
        updated = await devicesModel.updateDevice(deviceId, patch);
    } catch (err) {
        throw toAppError(err);
    }
    if (!updated) {
        throw new ConflictError('Register this unit before editing it');
    }
    return toView(await getDevice(deviceId));
}

export async function removeDevice(deviceId: string): Promise<DeviceView> {
    await getDevice(deviceId);
    const removed = await devicesModel.removeDevice(deviceId);
    if (!removed) {
        throw new ConflictError('This unit has already been removed');
    }
    return toView(await getDevice(deviceId));
}

export async function acceptHardware(deviceId: string): Promise<DeviceView> {
    await getDevice(deviceId);
    const accepted = await devicesModel.acceptPendingHardware(deviceId);
    if (!accepted) {
        throw new ConflictError('This unit has no hardware change waiting to be accepted');
    }
    return toView(await getDevice(deviceId));
}

/**
 * A reader has reached us and said what it is made of. The caller (the MQTT bridge)
 * takes the code from the topic, which the broker token controls, never from the
 * message body.
 *
 * A code never seen before is added as 'pending' for an admin to register.
 *
 * Hardware IDs of a REGISTERED unit are protected:
 *  - an ID we have never seen for this unit is saved;
 *  - an ID that differs from the saved one is only held as "pending", so a
 *    swapped board or SIM is visible until an admin accepts it;
 *  - an ID that matches again clears its pending entry;
 *  - an ID left out of the report changes nothing.
 * A unit that isn't registered has nothing to protect yet: the latest IDs are saved,
 * so the admin sees the current hardware when deciding.
 */
export async function recordStatus(
    deviceCode: string,
    report: HardwareReport
): Promise<DeviceWithVehicle> {
    const isNew = await devicesModel.insertDeviceIfNew(deviceCode);
    if (isNew) {
        logger.info('New TapTrace "%s" is waiting for registration', deviceCode);
    }
    const device = await devicesModel.findDeviceByCode(deviceCode);
    if (!device) {
        throw new NotFoundError('TapTrace unit not found');
    }

    const isRegistered = device.status === 'registered';
    const saved: HardwareIds = {};
    const pending: HardwareIds = isRegistered ? { ...device.pending_hardware } : {};

    for (const field of HARDWARE_FIELDS) {
        const known = device[field] ?? undefined;
        // Upper case so that "aa:bb" and "AA:BB" count as the same address.
        const reported = report[field]?.trim().toUpperCase() || undefined;

        saved[field] = isRegistered ? (known ?? reported) : (reported ?? known);
        if (!isRegistered || !reported) continue;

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
