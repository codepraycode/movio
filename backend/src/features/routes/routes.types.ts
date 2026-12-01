import { Type } from 'class-transformer';
import {
    ArrayMinSize,
    IsArray,
    IsBoolean,
    IsLatitude,
    IsLongitude,
    IsNotEmpty,
    IsNumber,
    IsOptional,
    IsString,
    ValidateNested,
} from 'class-validator';
import type { Route, RouteStop } from '../../types';

// A route's stops in travel order: the first is the origin, the last the destination.
export class RouteStopDto implements RouteStop {
    @IsString()
    @IsNotEmpty()
    name!: string;

    @IsNumber()
    @IsLatitude()
    lat!: number;

    @IsNumber()
    @IsLongitude()
    lng!: number;
}

export class CreateRouteDto {
    @IsString()
    @IsNotEmpty()
    route_name!: string;

    @IsArray()
    @ArrayMinSize(2, { message: 'stops must contain at least 2 stops' })
    @ValidateNested({ each: true })
    @Type(() => RouteStopDto)
    stops!: RouteStopDto[];
}

export class UpdateRouteDto {
    @IsOptional()
    @IsString()
    @IsNotEmpty()
    route_name?: string;

    @IsOptional()
    @IsArray()
    @ArrayMinSize(2, { message: 'stops must contain at least 2 stops' })
    @ValidateNested({ each: true })
    @Type(() => RouteStopDto)
    stops?: RouteStopDto[];

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}

export type { Route };
