import {
    IsBoolean,
    IsIn,
    IsInt,
    IsNotEmpty,
    IsOptional,
    IsPositive,
    IsString,
    IsUUID,
} from 'class-validator';
import { VEHICLE_TYPES } from '../../types';
import type { Vehicle, VehicleType } from '../../types';

export interface VehicleWithDriver extends Vehicle {
    driver_name: string | null; // full name, or username until one is added
    default_route_name: string | null;
}

export class AssignDriverDto {
    @IsOptional()
    @IsString()
    driver_id?: string | null;
}

export class CreateVehicleDto {
    @IsString()
    @IsNotEmpty()
    plate_number!: string;

    @IsIn(VEHICLE_TYPES)
    vehicle_type!: VehicleType;

    @IsInt()
    @IsPositive()
    capacity!: number;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}

export class UpdateVehicleDto {
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    plate_number?: string;

    @IsOptional()
    @IsIn(VEHICLE_TYPES)
    vehicle_type?: VehicleType;

    @IsOptional()
    @IsInt()
    @IsPositive()
    capacity?: number;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;

    // null clears it
    @IsOptional()
    @IsUUID()
    default_route_id?: string | null;
}
