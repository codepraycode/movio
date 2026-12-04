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
    method: 'POST' | 'PUT' | 'PATCH' | 'DELETE',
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
    is_simulated: boolean // started from the Simulator page (local testing only)
    // A replay of a finished real trip (Replays page): when that trip started. null = live.
    replay_of: string | null
}

// Each round of a replay has its own trip id, a name-based UUID (version 5), while real
// trips get random ones (version 4). So a replay's id is recognised even after its round
// ended and it left the live list (backend features/replays/replays.service.ts).
export const isReplayTripId = (id: string) => id.charAt(14) === '5'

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
    // the trip complained about; all null when none was named
    plate_number: string | null
    route_name: string | null
    trip_start_time: string | null
}

export function getComplaints(status?: ComplaintStatus): Promise<Complaint[]> {
    const query = status ? `?status=${status}` : ''
    return apiGet<Complaint[]>(`/admin/complaints${query}`)
}

export function updateComplaintStatus(
    complaintId: string,
    status: ComplaintStatus
): Promise<Complaint> {
    return apiMutate<Complaint>(`/admin/complaints/${complaintId}`, 'PATCH', { status })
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
    default_route_id: string | null // given to trips started from the reader
    default_route_name: string | null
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
    default_route_id?: string | null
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
    registered_at: string | null // when an admin last registered it; null = never
    // Worked out by the backend (readiness.ts): a registered unit on an active
    // vehicle that has a driver is ready for trips; `missing` says what it lacks.
    ready: boolean
    missing: ('vehicle' | 'driver')[]
    // Heard from within the last 3 minutes (computed by the backend, online.ts).
    online: boolean
    // The latest health report (B5) and when it came. null until the unit sends one:
    // firmware 11 never does, so for it "online" only means "sent something recently".
    health: UnitHealth | null
    health_at: string | null
}

// What a unit reports about itself every minute. Every field is optional: the
// backend keeps only the fields it could read.
export interface UnitHealth {
    up?: number // seconds since the unit started
    csq?: number // signal quality 0-31, 99 = unknown
    fix?: 0 | 1 // GPS has a position
    sats?: number
    hdop?: number
    nfc?: number // card-reader checks in the last 10 s (0 = the reader is stuck)
    q?: number // records waiting to be sent
    trip?: 0 | 1
    rst?: string // why it last restarted
    bo?: number // brownouts since the counter was cleared
    mode?: 'normal' | 'gps' | 'nfc'
}

// One unit in the Control Room's "Vehicles" list: on a trip, or ready for one.
export interface FleetUnit {
    device_id: string
    device_code: string
    state: 'on_trip' | 'ready'
    last_seen: string | null
    online: boolean
    health_at: string | null // null = never sent a health report (firmware 11)
    vehicle: { vehicle_id: string; plate_number: string; vehicle_type: VehicleType }
    driver: { user_id: string; name: string }
    trip_id: string | null
    last_position: { latitude: number; longitude: number; recorded_at: string } | null
}

export function getFleet(): Promise<FleetUnit[]> {
    return apiGet<FleetUnit[]>('/admin/fleet')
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

// Remote checks (B6): what an admin asked a unit to do, and the lines it sent back.
export type CheckName = 'status' | 'gps' | 'nfc' | 'test' | 'retune' | 'stop' | 'restart'
export type CheckStatus = 'queued' | 'sent' | 'running' | 'done' | 'failed' | 'expired'

export interface DeviceCommand {
    command_id: number
    device_id: string
    command: CheckName
    args: number | null // minutes, for gps / nfc
    status: CheckStatus
    created_at: string
    finished_at: string | null
}

export interface DiagLine {
    diag_id: number
    device_id: string
    command_id: number | null // null = the unit said it on its own
    line: string
    received_at: string
}

export function sendDeviceCommand(
    deviceId: string,
    command: CheckName,
    minutes?: number
): Promise<DeviceCommand> {
    return apiMutate<DeviceCommand>(`/admin/devices/${deviceId}/commands`, 'POST', {
        command,
        ...(minutes === undefined ? {} : { args: minutes }),
    })
}

export function getDeviceCommands(deviceId: string): Promise<DeviceCommand[]> {
    return apiGet<DeviceCommand[]>(`/admin/devices/${deviceId}/commands`)
}

// With `since` (the last diag_id you have): only newer lines. Without: the latest 200.
export function getDeviceDiag(deviceId: string, since: number | null): Promise<DiagLine[]> {
    const query = since === null ? '' : `?since=${since}`
    return apiGet<DiagLine[]>(`/admin/devices/${deviceId}/diag${query}`)
}

export type UserRole = 'user' | 'driver' | 'transport_personnel'

export interface UserSummary {
    user_id: string
    username: string
    full_name: string | null
    email: string
    role: UserRole
    is_admin: boolean
}

export function getUsers(filter: {
    role?: UserRole
    search?: string
    withoutCard?: boolean // only accounts that have no active card
}): Promise<UserSummary[]> {
    const params = new URLSearchParams()
    if (filter.role) params.set('role', filter.role)
    if (filter.search) params.set('search', filter.search)
    if (filter.withoutCard) params.set('without_card', '1')
    return apiGet<UserSummary[]>(`/admin/users?${params}`)
}

export const getDrivers = () => getUsers({ role: 'driver' })

export function setUserRole(userId: string, role: UserRole): Promise<UserSummary> {
    return apiMutate<UserSummary>(`/admin/users/${userId}/role`, 'PATCH', { role })
}

export interface RouteStop {
    name: string
    lat: number
    lng: number
}

// One point of a route's road line (no name: it only shapes the line).
export interface RoutePoint {
    lat: number
    lng: number
}

export interface RouteRecord {
    route_id: string
    route_name: string
    stops: RouteStop[]
    path: RoutePoint[] | null // the road line, origin to destination; null = not drawn yet
    is_active: boolean
}

export function getRoutes(): Promise<RouteRecord[]> {
    return apiGet<RouteRecord[]>('/admin/routes')
}

export function createRoute(
    routeName: string,
    stops: RouteStop[],
    path: RoutePoint[] | null
): Promise<RouteRecord> {
    return apiMutate<RouteRecord>('/admin/routes', 'POST', {
        route_name: routeName,
        stops,
        path,
    })
}

export interface RoutePatch {
    route_name?: string
    stops?: RouteStop[]
    path?: RoutePoint[] | null // omitted = leave the line alone, null = clear it
    is_active?: boolean
}

export function updateRoute(routeId: string, patch: RoutePatch): Promise<RouteRecord> {
    return apiMutate<RouteRecord>(`/admin/routes/${routeId}`, 'PATCH', patch)
}

export type TripStatus = 'active' | 'completed' | 'cancelled'

export interface TripRow {
    trip_id: string
    status: TripStatus
    start_time: string
    end_time: string | null
    plate_number: string
    vehicle_type: VehicleType
    capacity: number
    route_id: string | null
    route_name: string | null
    origin_name: string | null
    destination_name: string | null
    driver_name: string
    passenger_count: number // aboard now while active, riders carried once ended
    total_boardings: number
    unresolved_complaints: number
    is_simulated: boolean
}

export function getTrips(): Promise<TripRow[]> {
    return apiGet<TripRow[]>('/admin/trips')
}

export interface TripPassenger {
    event_id: string
    passenger_name: string
    matric_no: string | null
    boarded_at: string
    alighted_at: string | null
    aboard_until_end: boolean // never tapped out
}

export interface TripPosition {
    latitude: number
    longitude: number
    recorded_at: string
}

export interface TripDetail {
    trip_id: string
    status: TripStatus
    start_time: string
    end_time: string | null
    plate_number: string
    vehicle_type: VehicleType
    capacity: number
    driver_name: string
    driver_phone: string | null
    device_code: string | null
    route_id: string | null
    route_name: string | null
    route_stops: RouteStop[] | null
    is_simulated: boolean
    boardings: number
    peak_aboard: number
    positions: number
    distance_km: number
    passengers: TripPassenger[]
    path: TripPosition[] // oldest first
    complaints: Complaint[]
}

export function getTripDetail(tripId: string): Promise<TripDetail> {
    return apiGet<TripDetail>(`/admin/trips/${tripId}`)
}

export function setTripRoute(tripId: string, routeId: string | null): Promise<TripDetail> {
    return apiMutate<TripDetail>(`/admin/trips/${tripId}`, 'PATCH', { route_id: routeId })
}

export function endTrip(tripId: string): Promise<unknown> {
    return apiMutate(`/admin/trips/${tripId}/end`, 'POST', {})
}

// ---- Reports ----

export type PeriodDays = '7' | '30' | '90' | 'all'

export interface TripTotals {
    trips: number
    trips_ongoing: number
    ended_trips: number
    empty_trips: number
    avg_boardings_per_trip: number | null
    avg_trip_minutes: number | null
    avg_peak_seat_share: number | null // 0..1
    trips_with_gps: number
    positions: number
    distance_km: number
}

export interface TripGroup {
    trips: number
    boardings: number
    distance_km: number
    hours: number
}

export interface OperationsReport {
    totals: TripTotals & { boardings: number; riders: number }
    daily: { day: string; trips: number; boardings: number }[]
    hourly: { hour: number; boardings: number }[]
    by_route: (TripGroup & { route_name: string })[]
    by_vehicle: (TripGroup & { plate_number: string; vehicle_type: VehicleType })[]
    complaints: { open: number; under_review: number; resolved: number; naming_a_trip: number }
}

export type PaystackMode = 'test' | 'live' | 'not_configured'

export interface FinanceReport {
    fare_naira: number
    paystack_mode: PaystackMode
    totals: {
        received_naira: number
        cash_naira: number
        online_naira: number
        credits_sold: number
        top_ups: number
        rides: number
        ride_value_naira: number
        outstanding_credits: number
        outstanding_value_naira: number
        wallets_with_credit: number
        paying_accounts: number
        valued_at_todays_fare: number
    }
    daily: { day: string; cash_naira: number; online_naira: number; ride_value_naira: number }[]
    by_route: { route_name: string; rides: number; value_naira: number }[]
    cash_by_staff: { staff_name: string; top_ups: number; credits: number; value_naira: number }[]
}

export interface UsersReport {
    accounts: {
        accounts: number
        new_accounts: number
        passengers: number
        drivers: number
        transport_personnel: number
        admins: number
        profiles_complete: number
    }
    progress: { signed_up: number; with_card: number; topped_up: number; rode: number }
    riders: { riders: number; repeat_riders: number; first_time_riders: number; boardings: number }
    daily: { day: string; new_accounts: number; riders: number }[]
}

// ---- People (super admin only) ----

export interface PeopleSummary {
    totals: { accounts: number; joined: number; joined_before: number | null }
    kinds: { passengers: number; drivers: number; transport_personnel: number; admins: number }
    progress: {
        passengers: number
        profile_complete: number
        with_card: number
        topped_up: number
        boarded: number
        median_days_to_first_ride: number | null
    }
    daily: { day: string; joined: number }[]
}

export type PersonKind = 'all' | 'passenger' | 'driver' | 'transport_personnel' | 'admin'
export type PersonStage = 'all' | 'no_card' | 'no_topup' | 'never_boarded'

export interface Person {
    user_id: string
    username: string
    full_name: string | null
    email: string
    matric_no: string | null
    phone: string | null
    role: UserRole
    is_admin: boolean
    joined_at: string
    has_card: boolean
    balance_credits: number
    top_ups: number
    boardings: number
    last_boarded_at: string | null
}

export interface PeoplePage {
    total: number
    page: number
    page_size: number
    people: Person[]
}

export const getPeopleSummary = (days: PeriodDays) =>
    apiGet<PeopleSummary>(`/admin/people/summary?days=${days}`)

export function getPeople(filter: {
    days: PeriodDays
    search: string
    kind: PersonKind
    stage: PersonStage
    page: number
}) {
    const params = new URLSearchParams({
        days: filter.days,
        kind: filter.kind,
        stage: filter.stage,
        page: String(filter.page),
    })
    if (filter.search.trim()) params.set('search', filter.search.trim())
    return apiGet<PeoplePage>(`/admin/people?${params}`)
}

export type FuelType = 'petrol' | 'diesel'

export interface VehicleFuel {
    fuel?: FuelType | null
    litres_per_100km?: number | null
}

export interface SustainabilityAssumptions {
    litres_saved_per_ride?: number | null
    saved_fuel?: FuelType | null
    source_note?: string | null
    bus?: VehicleFuel | null
    cab?: VehicleFuel | null
    tricycle?: VehicleFuel | null
}

export interface SustainabilityReport {
    measured: TripTotals & { boardings: number; riders: number; units_registered: number }
    saved: { litres: number | null; co2_kg: number | null }
    fleet: {
        vehicle_type: VehicleType
        trips: number
        boardings: number
        distance_km: number
        fuel: FuelType | null
        litres_per_100km: number | null
        litres: number | null
        co2_kg: number | null
    }[]
    fleet_total: { litres: number; co2_kg: number } | null
    daily: { day: string; boardings: number; distance_km: number }[]
    assumptions: SustainabilityAssumptions
    co2_factors: Record<FuelType, number> & { source: { name: string; url: string } }
}

export const getOperationsReport = (days: PeriodDays) =>
    apiGet<OperationsReport>(`/admin/reports/operations?days=${days}`)
export const getFinanceReport = (days: PeriodDays) =>
    apiGet<FinanceReport>(`/admin/reports/finance?days=${days}`)
export const getUsersReport = (days: PeriodDays) =>
    apiGet<UsersReport>(`/admin/reports/users?days=${days}`)
export const getSustainabilityReport = (days: PeriodDays) =>
    apiGet<SustainabilityReport>(`/admin/reports/sustainability?days=${days}`)

// ---- Settings ----

export interface Settings {
    fare_naira: number
    fare_source: 'settings' | 'server_default'
    server_default_fare_naira: number
    repeat_tap_seconds: number
    sustainability: SustainabilityAssumptions
    updated_at: string | null
    updated_by_name: string | null
    system: {
        taptrace_bridge: {
            state: 'connected' | 'disconnected' | 'off'
            last_message_at: string | null
        }
        paystack: PaystackMode
        super_admin_configured: boolean
        cors_restricted: boolean
    }
}

export const getSettings = () => apiGet<Settings>('/admin/settings')

export function saveRules(patch: {
    fare_naira?: number | null
    repeat_tap_seconds?: number
}): Promise<Settings> {
    return apiMutate<Settings>('/admin/settings', 'PATCH', patch)
}

export function saveSustainability(assumptions: SustainabilityAssumptions): Promise<Settings> {
    return apiMutate<Settings>('/admin/settings/sustainability', 'PUT', assumptions)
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

// ---- Simulator (local testing only: the backend must have SIMULATOR_ENABLED=true) ----

export interface Simulation {
    trip_id: string
    device_id: string // the TapTrace unit being played
    device_code: string
    vehicle_id: string
    plate_number: string
    route_id: string
    route_name: string
    speed_kmh: number
    started_at: string
    lat: number
    lng: number
    progress: number // 0 = origin, 1 = destination
    heading_to: 'destination' | 'origin'
}

export interface SimulatorState {
    enabled: boolean
    interval_seconds: number
    runs: Simulation[]
}

export const getSimulator = () => apiGet<SimulatorState>('/admin/simulator')

export function startSimulation(body: {
    device_id: string
    route_id?: string
    speed_kmh?: number
}): Promise<Simulation> {
    return apiMutate<Simulation>('/admin/simulator/trips', 'POST', body)
}

export function endSimulation(tripId: string): Promise<null> {
    return apiMutate<null>(`/admin/simulator/trips/${tripId}/end`, 'POST')
}

// ---- Cards: reading a card on a TapTrace unit, and linking it to an account

// One card seen during a reading: how many separate taps, and who has it already.
export interface EnrolTap {
    uid: string
    count: number
    last_at: string
    linked_to: string | null // username
}

export interface EnrolSession {
    session_id: string
    device_id: string
    device_code: string
    started_at: string
    expires_at: string
    ended_at: string | null // null while the reading is open
    taps: EnrolTap[]
    confirm_taps: number // separate taps that confirm a card
}

export const startEnrolSession = (deviceId: string) =>
    apiMutate<EnrolSession>('/admin/enrol-sessions', 'POST', { device_id: deviceId })

export const getEnrolSession = (sessionId: string) =>
    apiGet<EnrolSession>(`/admin/enrol-sessions/${sessionId}`)

export const stopEnrolSession = (sessionId: string) =>
    apiMutate<EnrolSession>(`/admin/enrol-sessions/${sessionId}/stop`, 'POST', {})

export const extendEnrolSession = (sessionId: string) =>
    apiMutate<EnrolSession>(`/admin/enrol-sessions/${sessionId}/extend`, 'POST', {})

// Shape of the private 'enrol:ended' socket event (admins only).
export type EnrolEndReason = 'stopped' | 'expired' | 'trip_started'

export interface Card {
    credential_id: string
    nfc_uid: string
    registered_at: string // when it was linked
    user_id: string
    username: string
    full_name: string | null
    linked_by_username: string | null
}

export function getCards(search?: string): Promise<Card[]> {
    const params = new URLSearchParams()
    if (search) params.set('search', search)
    return apiGet<Card[]>(`/admin/cards?${params}`)
}

export const linkCard = (card: { uid: string; user_id: string; session_id: string }) =>
    apiMutate<Card>('/admin/cards', 'POST', card)

export const unlinkCard = (credentialId: string) =>
    apiMutate<Card>(`/admin/cards/${credentialId}/unlink`, 'POST', {})

// ---- Replays of recorded trips (super admin only) ----

export interface RecordedTrip {
    trip_id: string
    device_code: string | null
    plate_number: string
    route_name: string | null
    start_time: string
    end_time: string
    points: number
    on_campus_points: number
    replaying: boolean
}

export interface Replay {
    replay_id: string
    source_trip_id: string
    device_code: string | null
    plate_number: string
    route_name: string | null
    source_start: string
    source_end: string
    points: number
    started_at: string
    started_by_name: string | null
    current_trip_id: string
    progress: number
    loops_completed: number
}

export interface ReplayState {
    public: boolean
    running: Replay[]
    recordable: RecordedTrip[]
}

export const getReplays = () => apiGet<ReplayState>('/admin/replays')
export const startReplay = (tripId: string) =>
    apiMutate<Replay>('/admin/replays', 'POST', { trip_id: tripId })
export const stopReplay = (replayId: string) =>
    apiMutate<null>(`/admin/replays/${replayId}/stop`, 'POST')
