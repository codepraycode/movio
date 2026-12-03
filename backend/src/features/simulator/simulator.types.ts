import { IsNumber, IsOptional, IsUUID, Max, Min } from 'class-validator';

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
