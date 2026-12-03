import { IsNumber, IsOptional, IsString, IsUUID, Matches, Max, Min } from 'class-validator';

export class StartSimulationDto {
    // The TapTrace unit to play. Its vehicle, that vehicle's driver and usual route
    // come from Fleet, exactly as for the real reader.
    @IsUUID()
    device_id!: string;

    // Omitted = the vehicle's usual route (Fleet), the same one a reader's trip gets.
    @IsOptional()
    @IsUUID()
    route_id?: string;

    // Campus shuttles crawl; 20 km/h is a believable default.
    @IsOptional()
    @IsNumber()
    @Min(5)
    @Max(60)
    speed_kmh?: number;
}

export class SimulatedTapDto {
    // A card UID as the reader sends it: hex, 4 or 7 bytes (8 or 14 characters).
    @IsString()
    @Matches(/^[0-9A-Fa-f]{8,20}$/, { message: 'uid must be 8-20 hex characters, e.g. C137606A' })
    uid!: string;
}

export interface SimulationView {
    trip_id: string;
    device_id: string;
    device_code: string;
    vehicle_id: string;
    plate_number: string;
    route_id: string;
    route_name: string;
    speed_kmh: number;
    started_at: string;
    lat: number;
    lng: number;
    // 0 = origin, 1 = destination; the vehicle drives there and back until ended
    progress: number;
    heading_to: 'destination' | 'origin';
}

export interface SimulatorState {
    enabled: boolean;
    interval_seconds: number;
    runs: SimulationView[];
}
