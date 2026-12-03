import { IsNotEmpty, IsOptional, IsString, IsUUID, ValidateIf } from 'class-validator';
import type { ComplaintWithStudent } from '../complaints/complaints.types';
import type { TripFacts } from '../reports/trip-facts.model';
import type { Route, RouteStop, Trip, Vehicle } from '../../types';

export class TripStartDto {
    @IsString()
    @IsNotEmpty()
    vehicle_id!: string;

    @IsOptional()
    @IsString()
    route_id?: string;

    @IsOptional()
    @IsString()
    device_id?: string;
}

/** PATCH /admin/trips/:id - the route a trip is on. null = no route. */
export class SetTripRouteDto {
    // must be sent: either a route's id or null
    @ValidateIf((_object, value) => value !== null)
    @IsUUID()
    route_id!: string | null;
}

export interface TripMonitorRow
    extends Pick<Trip, 'trip_id' | 'status' | 'start_time' | 'end_time' | 'route_id' | 'is_simulated'>,
        Pick<Vehicle, 'plate_number' | 'vehicle_type' | 'capacity'> {
    route_name: Route['route_name'] | null;
    origin_name: string | null;
    destination_name: string | null;
    driver_name: string;
    passenger_count: number;
    total_boardings: number;
    unresolved_complaints: number;
}

export interface TripDetailRow {
    driver_name: string;
    driver_phone: string | null;
    device_code: string | null;
    route_id: string | null;
    route_name: string | null;
    route_stops: RouteStop[] | null;
    is_simulated: boolean;
}

export interface TripPassenger {
    event_id: string;
    passenger_name: string;
    matric_no: string | null;
    boarded_at: Date;
    alighted_at: Date | null;
    aboard_until_end: boolean; // never tapped out; closed when the trip ended
}

export interface TripPosition {
    latitude: number;
    longitude: number;
    recorded_at: Date;
}

/** GET /admin/trips/:id - everything the dashboard shows about one trip. */
export interface TripDetail extends TripFacts, Omit<TripDetailRow, 'route_name'> {
    passengers: TripPassenger[];
    path: TripPosition[];
    complaints: ComplaintWithStudent[];
}
