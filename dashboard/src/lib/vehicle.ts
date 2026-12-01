import type { VehicleType } from './api'

// "tricycle" is the database value; on campus it is a keke.
export const VEHICLE_TYPE_LABEL: Record<VehicleType, string> = {
    bus: 'Bus',
    cab: 'Cab',
    tricycle: 'Keke',
}
