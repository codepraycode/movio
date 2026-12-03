import type { DeviceStatus } from '../../types';

/**
 * Whether a TapTrace unit may run trips (CLAUDE.md §9, plan step B8).
 * The unit is what MovIO tracks; its vehicle and that vehicle's driver are settings
 * attached to it on the dashboard. A unit is READY when it is
 *   registered  AND  on an active vehicle  AND  that vehicle has a driver.
 * Computed every time from the database rows, never stored.
 */
export interface ReadinessInput {
    status: DeviceStatus;
    hasVehicle: boolean; // the unit is fitted to a vehicle
    vehicleActive: boolean; // that vehicle is not deactivated
    hasDriver: boolean; // that vehicle has an assigned driver
}

export type Missing = 'vehicle' | 'driver';

export interface Readiness {
    ready: boolean;
    // What an admin still has to give a REGISTERED unit. Empty for a unit that is
    // waiting or removed: there the first step is registering (or never) not a setting.
    // A deactivated vehicle counts as "needs a vehicle"; "needs a driver" is only
    // said once there is a usable vehicle to give a driver to.
    missing: Missing[];
}

export function readinessOf(input: ReadinessInput): Readiness {
    if (input.status !== 'registered') return { ready: false, missing: [] };
    if (!input.hasVehicle || !input.vehicleActive) return { ready: false, missing: ['vehicle'] };
    if (!input.hasDriver) return { ready: false, missing: ['driver'] };
    return { ready: true, missing: [] };
}

/** The words for a log line or a screen: "a vehicle", "a driver". */
export function describeMissing(missing: Missing[]): string {
    return missing.map((m) => `a ${m}`).join(' and ');
}
