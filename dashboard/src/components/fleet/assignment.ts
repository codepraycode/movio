import { assignDriver, updateVehicle, type Vehicle } from '../../lib/api'

// Who drives a vehicle, and the route its trips get when started on the unit.
export interface Assignment {
    driverId: string // '' = no one
    routeId: string // '' = none
}

export const assignmentOf = (vehicle: Vehicle | undefined | null): Assignment => ({
    driverId: vehicle?.assigned_driver_id ?? '',
    routeId: vehicle?.default_route_id ?? '',
})

/** Sends only what differs from the vehicle as it is now. */
export async function saveAssignment(vehicle: Vehicle, next: Assignment): Promise<void> {
    const routeId = next.routeId || null
    if (routeId !== vehicle.default_route_id) {
        await updateVehicle(vehicle.vehicle_id, { default_route_id: routeId })
    }
    const driverId = next.driverId || null
    if (driverId !== vehicle.assigned_driver_id) {
        await assignDriver(vehicle.vehicle_id, driverId)
    }
}
