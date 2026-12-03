/**
 * TypeScript interfaces mirroring backend/db/schema.sql, table for table.
 * These describe what `pg` actually returns for a full row (see config/db.ts
 * for the NUMERIC type parser that makes DECIMAL columns come back as
 * `number`, not `string` - pg's own default). Feature-level model/service
 * files should type their query results against these (directly, or via
 * Pick<>/composition for joined queries) instead of `Record<string, unknown>`.
 */

// What the account does in the transport service. Admin rights are separate
// (`is_admin`), so any account can have them without losing its role.
export const USER_ROLES = ['user', 'driver', 'transport_personnel'] as const;
export type UserRole = (typeof USER_ROLES)[number];

export interface User {
    user_id: string;
    username: string;
    email: string;
    password_hash: string;
    full_name: string | null;
    matric_no: string | null; // typed by the user, not verified
    phone: string | null;
    role: UserRole;
    is_admin: boolean;
    created_at: Date;
}

export const NFC_CREDENTIAL_TYPES = ['mifare_card', 'hce_phone'] as const;
export type NfcCredentialType = (typeof NFC_CREDENTIAL_TYPES)[number];

export interface NfcCredential {
    credential_id: string;
    user_id: string;
    nfc_uid: string;
    credential_type: NfcCredentialType;
    is_active: boolean;
    registered_at: Date;
}

export const VEHICLE_TYPES = ['bus', 'cab', 'tricycle'] as const;
export type VehicleType = (typeof VEHICLE_TYPES)[number];

export interface Vehicle {
    vehicle_id: string;
    plate_number: string;
    vehicle_type: VehicleType;
    capacity: number;
    is_active: boolean;
    assigned_driver_id: string | null;
    default_route_id: string | null; // given to trips started from the reader's button
}

export interface RouteStop {
    name: string;
    lat: number;
    lng: number;
}

export interface RoutePoint {
    lat: number;
    lng: number;
}

export interface Route {
    route_id: string;
    route_name: string;
    stops: RouteStop[];
    path: RoutePoint[] | null; // the road line, origin to destination; null = not drawn yet
    is_active: boolean;
}

// 'pending' = reached us, waiting for an admin. Only 'registered' units may work.
export const DEVICE_STATUSES = ['pending', 'registered', 'removed'] as const;
export type DeviceStatus = (typeof DEVICE_STATUSES)[number];

// What a unit says about itself on  .../health  (bridge.types.ts: parseHealth). Every field
// is optional: a missing or invalid one is dropped, never guessed.
export interface UnitHealth {
    up?: number; // seconds since it started
    csq?: number; // signal quality, 0-31 (99 = unknown)
    fix?: 0 | 1; // GPS has a position
    sats?: number; // satellites used
    hdop?: number; // GPS accuracy, lower is better
    nfc?: number; // card-reader checks in the last 10 s (0 = the reader is stuck)
    q?: number; // records waiting to be sent
    trip?: 0 | 1; // a trip is running
    rst?: string; // why it last restarted
    bo?: number; // brownouts since the counter was cleared
    mode?: 'normal' | 'gps' | 'nfc'; // normal, or a remote check running (B6)
}

export interface TapTraceDevice {
    device_id: string;
    device_code: string; // "taptrace-01": MQTT topic name and the label on the box
    vehicle_id: string | null;
    sim_number: string | null;
    firmware_version: string | null;
    last_seen: Date | null;
    hardware_mac: string | null;
    modem_imei: string | null;
    sim_iccid: string | null;
    // reported IDs that differ from the saved ones, until an admin accepts them
    pending_hardware: { hardware_mac?: string; modem_imei?: string; sim_iccid?: string } | null;
    status: DeviceStatus;
    first_seen_at: Date;
    registered_at: Date | null;
    health: UnitHealth | null;
    health_at: Date | null;
}

export const TRIP_STATUSES = ['active', 'completed', 'cancelled'] as const;
export type TripStatus = (typeof TRIP_STATUSES)[number];

export interface Trip {
    trip_id: string;
    vehicle_id: string;
    driver_id: string;
    route_id: string | null;
    device_id: string | null;
    start_time: Date;
    end_time: Date | null;
    status: TripStatus;
    is_simulated: boolean; // started from the dashboard simulator (local testing only)
}

export interface LocationUpdate {
    update_id: string;
    trip_id: string;
    latitude: number;
    longitude: number;
    recorded_at: Date;
}

export interface TransitWallet {
    wallet_id: string;
    user_id: string;
    balance_credits: number;
    last_updated: Date;
}

export const CREDIT_TRANSACTION_TYPES = [
    'topup_app',
    'topup_cash',
    'boarding_deduction',
    'redemption',
] as const;
export type CreditTransactionType = (typeof CREDIT_TRANSACTION_TYPES)[number];

export interface CreditTransaction {
    transaction_id: string;
    wallet_id: string;
    amount: number;
    type: CreditTransactionType;
    reference: string | null;
    // money received (top-up) or fare value (boarding, negative); null on old rows
    value_naira: number | null;
    created_at: Date;
}

export interface BoardingEvent {
    event_id: string;
    trip_id: string;
    student_id: string;
    credential_id: string;
    boarded_at: Date;
    alighted_at: Date | null; // null while the student is still aboard; set on tap-out or trip end
    latitude: number | null;
    longitude: number | null;
}

export const COMPLAINT_STATUSES = ['open', 'under_review', 'resolved'] as const;
export type ComplaintStatus = (typeof COMPLAINT_STATUSES)[number];

// 'complaint' = a normal issue report; 'account_deletion' = a data/account
// deletion request routed through the same review pipeline (Google Play
// requires a public deletion-request path — see website/DeleteAccount).
export const COMPLAINT_CATEGORIES = ['complaint', 'account_deletion'] as const;
export type ComplaintCategory = (typeof COMPLAINT_CATEGORIES)[number];

export interface Complaint {
    complaint_id: string;
    // null for a guest submission (website, no login) — traceable instead via
    // contact_email/contact_phone. Enforced by complaints_identity_check.
    student_id: string | null;
    trip_id: string | null;
    description: string;
    status: ComplaintStatus;
    category: ComplaintCategory;
    contact_email: string | null;
    contact_phone: string | null;
    created_at: Date;
}

export const FUEL_TYPES = ['petrol', 'diesel'] as const;
export type FuelType = (typeof FUEL_TYPES)[number];

export interface VehicleFuel {
    fuel?: FuelType | null;
    litres_per_100km?: number | null;
}

// Typed in by an admin. A missing value means "not known yet": nothing is assumed.
export interface SustainabilityAssumptions {
    litres_saved_per_ride?: number | null;
    saved_fuel?: FuelType | null; // the fuel those avoided trips would have burned
    source_note?: string | null; // who gave the figures, and when
    bus?: VehicleFuel | null;
    cab?: VehicleFuel | null;
    tricycle?: VehicleFuel | null;
}
