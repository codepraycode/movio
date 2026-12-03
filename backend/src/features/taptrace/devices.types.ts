import { IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { DeviceStatus, TapTraceDevice } from '../../types';
import type { Readiness } from './readiness';

export interface DeviceWithVehicle extends TapTraceDevice {
    plate_number: string | null; // null = not on a vehicle
    vehicle_active: boolean | null; // null = not on a vehicle
    has_driver: boolean; // the vehicle has an assigned driver
}

/** One row of the Control Room's "Vehicles" list: a unit that is on a trip or ready for one. */
export type FleetRow = Omit<FleetUnit, 'online'>;

export interface FleetUnit {
    device_id: string;
    device_code: string;
    state: 'on_trip' | 'ready';
    last_seen: Date | null;
    health_at: Date | null; // null = this unit has never sent a health report (firmware 11)
    online: boolean;
    vehicle: { vehicle_id: string; plate_number: string; vehicle_type: string };
    driver: { user_id: string; name: string };
    trip_id: string | null;
    last_position: { latitude: number; longitude: number; recorded_at: string } | null;
}

/** What the admin API returns: the row, whether the unit may run trips, and whether it is online. */
export type DeviceView = DeviceWithVehicle & Readiness & { online: boolean };

/** What a unit's retained `config` message is built from (bridge.types.ts: buildConfig). */
export interface ConfigSource {
    status: DeviceStatus;
    plate_number: string | null; // null = not on a vehicle
    vehicle_active: boolean | null; // null = not on a vehicle
    has_driver: boolean; // the vehicle has an assigned driver
}

/** The IDs a reader can report about its own parts. */
export const HARDWARE_FIELDS = ['hardware_mac', 'modem_imei', 'sim_iccid'] as const;
export type HardwareField = (typeof HARDWARE_FIELDS)[number];
export type HardwareIds = Partial<Record<HardwareField, string>>;

export interface HardwareReport extends HardwareIds {
    firmware_version?: string;
}

// Same rule as the database CHECK: the code becomes part of the MQTT topic.
export const DEVICE_CODE_PATTERN = /^[a-z0-9-]{3,32}$/;

// Any 8-4-4-4-12 hex id, which is what Postgres accepts. Not @IsUUID(): that rejects
// hand-written ids such as the seed vehicle 11111111-1111-1111-1111-111111111111.
export const ID_PATTERN = /^[0-9a-f]{8}(-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i;
const VEHICLE_ID_MESSAGE = { message: 'vehicle_id must be a vehicle id' };

// There is no "create" DTO: a unit creates its own row by reaching the backend.
// Its code is never editable, because the broker token and the firmware are tied to it.
// Used both to register a unit and to edit a registered one.
export class DeviceDetailsDto {
    // null means "not fitted to a vehicle"; leaving the field out keeps the current one
    @IsOptional()
    @Matches(ID_PATTERN, VEHICLE_ID_MESSAGE)
    vehicle_id?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    sim_number?: string | null;
}
