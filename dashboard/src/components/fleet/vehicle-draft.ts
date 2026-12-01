import type { Vehicle, VehicleType } from '../../lib/api'

// A vehicle's own details while they are being typed.
export interface VehicleDraft {
    plate: string
    type: VehicleType
    capacity: string
}

export const draftOf = (vehicle: Vehicle | null): VehicleDraft => ({
    plate: vehicle?.plate_number ?? '',
    type: vehicle?.vehicle_type ?? 'bus',
    capacity: vehicle ? String(vehicle.capacity) : '',
})

/** What is wrong with the draft, or null if it can be saved. */
export function draftProblem({ plate, capacity }: VehicleDraft): string | null {
    if (!plate.trim()) return 'Plate number is required.'
    const seats = Number(capacity)
    if (!Number.isInteger(seats) || seats <= 0) return 'Capacity must be a positive whole number.'
    return null
}
