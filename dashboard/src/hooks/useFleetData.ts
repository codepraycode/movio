import {
    getDevices,
    getDrivers,
    getFleet,
    getRoutes,
    getVehicles,
    type FleetUnit,
    type RouteRecord,
    type TapTraceDevice,
    type UserSummary,
    type Vehicle,
} from '../lib/api'
import { useAutoRefresh } from './useAutoRefresh'
import { useDeviceHealth } from './useDeviceHealth'
import { useResource } from './useResource'

// How often the page asks again, so a unit that has just been switched on appears by itself.
const REFRESH_MS = 5000

// Units, vehicles, drivers, routes and who is on a trip: Fleet's tabs and a unit's own
// screen need the same five lists (a unit's row needs its vehicle and driver, a vehicle's
// row its unit, and so on), so they are loaded together.
const loadFleet = () =>
    Promise.all([getDevices(), getVehicles(), getDrivers(), getRoutes(), getFleet()])

export interface FleetData {
    devices: TapTraceDevice[]
    vehicles: Vehicle[]
    drivers: UserSummary[]
    routes: RouteRecord[]
    fleet: FleetUnit[]
}

// Loaded on a timer and again at once whenever a unit's health report arrives (the admins'
// socket room) or a trip starts, ends or someone taps. `data` is null until the first load.
export function useFleetData() {
    const { data, error, refresh } = useResource(loadFleet, 'Could not load the fleet.')
    useAutoRefresh(refresh, REFRESH_MS)
    useDeviceHealth(refresh)

    const loaded: FleetData | null = data && {
        devices: data[0],
        vehicles: data[1],
        drivers: data[2],
        routes: data[3],
        fleet: data[4],
    }
    return { data: loaded, error, refresh }
}
