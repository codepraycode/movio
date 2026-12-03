import { Type } from 'class-transformer';
import {
    ArrayMaxSize,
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
import type { Route, RoutePoint, RouteStop } from '../../types';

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

// One point of a route's road line. No name: it only shapes the line.
export class RoutePointDto implements RoutePoint {
    @IsNumber()
    @IsLatitude()
    lat!: number;

    @IsNumber()
    @IsLongitude()
    lng!: number;
}

// The line is capped so one route can't make every roster download huge on 2G.
export const MAX_PATH_POINTS = 500;

export class CreateRouteDto {
    @IsString()
    @IsNotEmpty()
    route_name!: string;

    @IsArray()
    @ArrayMinSize(2, { message: 'stops must contain at least 2 stops' })
    @ValidateNested({ each: true })
    @Type(() => RouteStopDto)
    stops!: RouteStopDto[];

    @IsOptional()
    @IsArray()
    @ArrayMinSize(2, { message: 'path must contain at least 2 points' })
    @ArrayMaxSize(MAX_PATH_POINTS, { message: `path can have at most ${MAX_PATH_POINTS} points` })
    @ValidateNested({ each: true })
    @Type(() => RoutePointDto)
    path?: RoutePointDto[] | null;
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

    // Omitted = leave the line alone. null = clear it (back to straight segments).
    @IsOptional()
    @IsArray()
    @ArrayMinSize(2, { message: 'path must contain at least 2 points' })
    @ArrayMaxSize(MAX_PATH_POINTS, { message: `path can have at most ${MAX_PATH_POINTS} points` })
    @ValidateNested({ each: true })
    @Type(() => RoutePointDto)
    path?: RoutePointDto[] | null;

    @IsOptional()
    @IsBoolean()
    is_active?: boolean;
}

export type { Route };
