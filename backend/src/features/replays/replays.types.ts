import { IsUUID } from 'class-validator';

export class StartReplayDto {
    @IsUUID()
    trip_id!: string;
}

/** A finished real trip that can be replayed (it has at least two recorded positions). */
export interface RecordedTrip {
    trip_id: string;
    device_code: string | null;
    plate_number: string;
    route_name: string | null;
    start_time: string;
    end_time: string;
    points: number;
    on_campus_points: number;
    replaying: boolean;
}

/** One recorded position, with its time measured from the trip's start. */
export interface ReplayPoint {
    lat: number;
    lng: number;
    offset_ms: number;
}

/** A running replay as the dashboard's Replays page shows it. */
export interface ReplayView {
    replay_id: string;
    source_trip_id: string;
    device_code: string | null;
    plate_number: string;
    route_name: string | null;
    source_start: string;
    source_end: string;
    points: number;
    started_at: string;
    started_by_name: string | null;
    /** The trip id the maps see right now (a new one each time the replay starts over). */
    current_trip_id: string;
    /** Played so far in this round, 0..1. */
    progress: number;
    loops_completed: number;
}

export interface ReplayState {
    /** false = only admins see replays on the maps (env REPLAYS_PUBLIC=false). */
    public: boolean;
    running: ReplayView[];
    recordable: RecordedTrip[];
}
