import { IsBoolean, IsOptional, IsString, Matches, MaxLength } from 'class-validator';
import type { TapTraceDevice } from '../../types';

export interface DeviceWithVehicle extends TapTraceDevice {
    plate_number: string | null;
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

export class RegisterDeviceDto {
    @Matches(DEVICE_CODE_PATTERN, {
        message: 'device_code must be 3-32 lowercase letters, digits or hyphens',
    })
    device_code!: string;

    @IsOptional()
    @Matches(ID_PATTERN, VEHICLE_ID_MESSAGE)
    vehicle_id?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    sim_number?: string | null;
}

// device_code is deliberately not editable: the broker token and the reader's
// firmware are tied to it. To rename a unit, deactivate it and register a new one.
export class UpdateDeviceDto {
    // null unassigns; leaving the field out keeps the current vehicle
    @IsOptional()
    @Matches(ID_PATTERN, VEHICLE_ID_MESSAGE)
    vehicle_id?: string | null;

    @IsOptional()
    @IsString()
    @MaxLength(20)
    sim_number?: string | null;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}
