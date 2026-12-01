import { getToken, clearToken } from './auth'

export const API_BASE_URL = import.meta.env.VITE_API_BASE_URL

// The backend mounts /health at the app root, not under /api/v1 - strip the
// versioned suffix so health checks hit the real, reachable path.
export const API_ORIGIN = API_BASE_URL.replace(/\/api\/v1\/?$/, '')

interface ApiFetchOptions extends RequestInit {
    skipAuth?: boolean
}

// Wraps fetch with the JWT Authorization header and a shared 401 handler -
// clears a stale/expired token and returns to /login so a dead session can't
// keep making authenticated calls.
export async function apiFetch(path: string, options: ApiFetchOptions = {}): Promise<Response> {
    const { skipAuth, headers, ...rest } = options
    const token = getToken()

    const response = await fetch(`${API_BASE_URL}${path}`, {
        ...rest,
        headers: {
            'Content-Type': 'application/json',
            ...(token && !skipAuth ? { Authorization: `Bearer ${token}` } : {}),
            ...headers,
        },
    })

    if (response.status === 401 && !skipAuth) {
        clearToken()
        window.location.href = '/login'
    }

    return response
}

interface ApiSuccessBody<T> {
    success: true
    message: string
    data: T
}

interface ApiErrorBody {
    success: false
    message: string
}

// Every endpoint below is admin-JWT-protected and returns the backend's
// standard {success,message,data} envelope - unwrap it here once instead of
// repeating the check in every screen component.
async function apiGet<T>(path: string): Promise<T> {
    const response = await apiFetch(path)
    const body = (await response.json()) as ApiSuccessBody<T> | ApiErrorBody
    if (!response.ok || !body.success) {
        throw new Error(body.message ?? 'Request failed')
    }
    return body.data
}

async function apiMutate<T>(
    path: string,
    method: 'POST' | 'PATCH' | 'DELETE',
    body?: unknown
): Promise<T> {
    const response = await apiFetch(path, { method, body: JSON.stringify(body) })
    const responseBody = (await response.json()) as ApiSuccessBody<T> | ApiErrorBody
    if (!response.ok || !responseBody.success) {
        throw new Error(responseBody.message ?? 'Request failed')
    }
    return responseBody.data
}

// The row GET /tracking/active returns; the `trip:started` socket event has the same shape.
export interface ActiveTrip {
    trip_id: string
    status: string
    start_time: string
    plate_number: string
    vehicle_type: VehicleType
    capacity: number
    driver_name: string
    passenger_count: number
    route_name: string | null
    latitude: number | null
    longitude: number | null
    last_location_at: string | null
}

export function getActiveTrips(): Promise<ActiveTrip[]> {
    return apiGet<ActiveTrip[]>('/tracking/active')
}

// Shape of the 'location:update' Socket.io event (backend/src/features/tracking/
// tracking.socket.ts). No vehicle/route metadata - just enough to move an
// already-known marker, not to introduce a new one.
export interface LocationUpdateEvent {
    trip_id: string
    latitude: number
    longitude: number
    recorded_at: string
}

// Socket.io 'trip:passengers', sent after every successful tap.
export interface PassengerUpdateEvent {
    trip_id: string
    passenger_count: number
}

export type ComplaintStatus = 'open' | 'under_review' | 'resolved'

export type ComplaintCategory = 'complaint' | 'account_deletion'

export interface Complaint {
    complaint_id: string
    // null for a guest (website, no login) submission — identify via contact fields.
    student_id: string | null
    trip_id: string | null
    description: string
    status: ComplaintStatus
    category: ComplaintCategory
    contact_email: string | null
    contact_phone: string | null
    created_at: string
    // full name, or username until one is added; null for a guest submission.
    student_name: string | null
}

export function getComplaints(status?: ComplaintStatus): Promise<Complaint[]> {
    const query = status ? `?status=${status}` : ''
    return apiGet<Complaint[]>(`/admin/complaints${query}`)
}

export async function updateComplaintStatus(
    complaintId: string,
    status: ComplaintStatus
): Promise<Complaint> {
    const response = await apiFetch(`/admin/complaints/${complaintId}`, {
        method: 'PATCH',
        body: JSON.stringify({ status }),
    })
    const body = (await response.json()) as ApiSuccessBody<Complaint> | ApiErrorBody
    if (!response.ok || !body.success) {
        throw new Error(body.message ?? 'Request failed')
    }
    return body.data
}

export type RidershipGroupBy = 'route' | 'vehicle' | 'day'

export interface RidershipRow {
    route_name?: string
    plate_number?: string
    day?: string
    boarding_count: number
}

export function getRidershipReport(groupBy: RidershipGroupBy): Promise<RidershipRow[]> {
    return apiGet<RidershipRow[]>(`/admin/reports/ridership?groupBy=${groupBy}`)
}

export type VehicleType = 'bus' | 'cab' | 'tricycle'

export interface Vehicle {
    vehicle_id: string
    plate_number: string
    vehicle_type: VehicleType
    capacity: number
    is_active: boolean
    assigned_driver_id: string | null
    driver_name: string | null
}

export function getVehicles(): Promise<Vehicle[]> {
    return apiGet<Vehicle[]>('/admin/vehicles')
}

export function assignDriver(vehicleId: string, driverId: string | null): Promise<Vehicle> {
    return apiMutate<Vehicle>(`/admin/vehicles/${vehicleId}/assign-driver`, 'PATCH', {
        driver_id: driverId,
    })
}

export function createVehicle(
    plateNumber: string,
    vehicleType: VehicleType,
    capacity: number
): Promise<Vehicle> {
    return apiMutate<Vehicle>('/admin/vehicles', 'POST', {
        plate_number: plateNumber,
        vehicle_type: vehicleType,
        capacity,
    })
}

export interface VehiclePatch {
    plate_number?: string
    vehicle_type?: VehicleType
    capacity?: number
    is_active?: boolean
}

export function updateVehicle(vehicleId: string, patch: VehiclePatch): Promise<Vehicle> {
    return apiMutate<Vehicle>(`/admin/vehicles/${vehicleId}`, 'PATCH', patch)
}

export interface HardwareIds {
    hardware_mac?: string
    modem_imei?: string
    sim_iccid?: string
}

export interface TapTraceDevice {
    device_id: string
    device_code: string
    vehicle_id: string | null
    plate_number: string | null
    sim_number: string | null
    firmware_version: string | null
    last_seen: string | null
    hardware_mac: string | null
    modem_imei: string | null
    sim_iccid: string | null
    pending_hardware: HardwareIds | null
    // 'pending' = reached the system, waiting for an admin
    status: 'pending' | 'registered' | 'removed'
    first_seen_at: string
}

export function getDevices(): Promise<TapTraceDevice[]> {
    return apiGet<TapTraceDevice[]>('/admin/devices')
}

export interface DeviceDetails {
    vehicle_id: string | null
    sim_number: string | null
}

export function registerDevice(deviceId: string, details: DeviceDetails): Promise<TapTraceDevice> {
    return apiMutate<TapTraceDevice>(`/admin/devices/${deviceId}/register`, 'POST', details)
}

export function updateDevice(deviceId: string, details: DeviceDetails): Promise<TapTraceDevice> {
    return apiMutate<TapTraceDevice>(`/admin/devices/${deviceId}`, 'PATCH', details)
}

export function removeDevice(deviceId: string): Promise<TapTraceDevice> {
    return apiMutate<TapTraceDevice>(`/admin/devices/${deviceId}`, 'DELETE')
}

export function acceptDeviceHardware(deviceId: string): Promise<TapTraceDevice> {
    return apiMutate<TapTraceDevice>(`/admin/devices/${deviceId}/accept-hardware`, 'POST', {})
}

export interface DriverUser {
    user_id: string
    username: string
    full_name: string | null
    email: string
    role: string
}

export function getDrivers(): Promise<DriverUser[]> {
    return apiGet<DriverUser[]>('/admin/users?role=driver')
}

export interface RouteStop {
    name: string
    lat: number
    lng: number
}

export interface RouteRecord {
    route_id: string
    route_name: string
    stops: RouteStop[]
    is_active: boolean
}

export function getRoutes(): Promise<RouteRecord[]> {
    return apiGet<RouteRecord[]>('/admin/routes')
}

export function createRoute(routeName: string, stops: RouteStop[]): Promise<RouteRecord> {
    return apiMutate<RouteRecord>('/admin/routes', 'POST', { route_name: routeName, stops })
}

export interface RoutePatch {
    route_name?: string
    stops?: RouteStop[]
    is_active?: boolean
}

export function updateRoute(routeId: string, patch: RoutePatch): Promise<RouteRecord> {
    return apiMutate<RouteRecord>(`/admin/routes/${routeId}`, 'PATCH', patch)
}

export type TripMonitorStatus = 'active' | 'completed' | 'cancelled'

export interface TripMonitorRow {
    trip_id: string
    status: TripMonitorStatus
    start_time: string
    end_time: string | null
    plate_number: string
    vehicle_type: VehicleType
    capacity: number
    route_name: string | null
    driver_name: string
    passenger_count: number
}

export function getTripsMonitor(): Promise<TripMonitorRow[]> {
    return apiGet<TripMonitorRow[]>('/admin/trips')
}

export interface AdminAccount {
    user_id: string
    username: string
    full_name: string | null
    email: string
    is_super_admin: boolean
}

export function getAdmins(): Promise<AdminAccount[]> {
    return apiGet<AdminAccount[]>('/admin/admins')
}

export function addAdmin(email: string): Promise<AdminAccount> {
    return apiMutate<AdminAccount>('/admin/admins', 'POST', { email })
}

export function removeAdmin(userId: string): Promise<AdminAccount> {
    return apiMutate<AdminAccount>(`/admin/admins/${userId}`, 'DELETE')
}
