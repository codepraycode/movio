import { Type } from 'class-transformer';
import {
    IsIn,
    IsInt,
    IsNumber,
    IsOptional,
    IsString,
    Max,
    MaxLength,
    Min,
    ValidateNested,
} from 'class-validator';
import { FUEL_TYPES } from '../../types';
import type { FuelType, SustainabilityAssumptions } from '../../types';
import type { BridgeStatus } from '../taptrace/bridge-status';

export interface SettingsRow {
    fare_naira: number | null; // null = use FARE_NAIRA from env
    repeat_tap_seconds: number;
    sustainability: SustainabilityAssumptions;
    updated_at: Date | null;
    updated_by_name: string | null;
}

export type PaystackMode = 'test' | 'live' | 'not_configured';

// How the server is set up. States only, never keys or addresses.
export interface SystemInfo {
    taptrace_bridge: BridgeStatus;
    paystack: PaystackMode;
    super_admin_configured: boolean;
    cors_restricted: boolean;
}

export interface SettingsView {
    fare_naira: number; // the fare in force
    fare_source: 'settings' | 'server_default';
    server_default_fare_naira: number;
    repeat_tap_seconds: number;
    sustainability: SustainabilityAssumptions;
    updated_at: Date | null;
    updated_by_name: string | null;
    system: SystemInfo;
}

/** PATCH /admin/settings - a field left out stays as it is. */
export class UpdateRulesDto {
    // null = go back to the server default (FARE_NAIRA)
    @IsOptional()
    @IsInt()
    @Min(1)
    @Max(100_000)
    fare_naira?: number | null;

    @IsOptional()
    @IsInt()
    @Min(5)
    @Max(600)
    repeat_tap_seconds?: number;
}

export class VehicleFuelDto {
    @IsOptional()
    @IsIn(FUEL_TYPES)
    fuel?: FuelType | null;

    @IsOptional()
    @IsNumber()
    @Min(0.1)
    @Max(200)
    litres_per_100km?: number | null;
}

/** PUT /admin/settings/sustainability - replaces all the assumptions at once. */
export class SustainabilityDto implements SustainabilityAssumptions {
    @IsOptional()
    @IsNumber()
    @Min(0.001)
    @Max(100)
    litres_saved_per_ride?: number | null;

    @IsOptional()
    @IsIn(FUEL_TYPES)
    saved_fuel?: FuelType | null;

    @IsOptional()
    @IsString()
    @MaxLength(300)
    source_note?: string | null;

    @IsOptional()
    @ValidateNested()
    @Type(() => VehicleFuelDto)
    bus?: VehicleFuelDto | null;

    @IsOptional()
    @ValidateNested()
    @Type(() => VehicleFuelDto)
    cab?: VehicleFuelDto | null;

    @IsOptional()
    @ValidateNested()
    @Type(() => VehicleFuelDto)
    tricycle?: VehicleFuelDto | null;
}
