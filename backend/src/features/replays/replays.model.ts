import { query } from '../../config/db';
import type { RecordedTrip, ReplayPoint } from './replays.types';

// The campus fence used by every map (CLAUDE.md §8). Shown on the Replays page so the
// super admin can see how much of a trip the public maps will draw.
const ON_CAMPUS = `latitude BETWEEN 7.28887 AND 7.31914 AND longitude BETWEEN 5.10894 AND 5.15525`;

// Only finished trips from a real reader can be replayed: never a simulated trip,
// never one still running.
const REPLAYABLE = `t.status = 'completed' AND NOT t.is_simulated AND t.end_time IS NOT NULL`;

/** The latest finished real trips with at least two positions, newest first. */
export async function findRecordedTrips(limit = 50): Promise<RecordedTrip[]> {
    const result = await query<RecordedTrip>(
        `SELECT t.trip_id, d.device_code, v.plate_number, r.route_name,
                t.start_time, t.end_time,
                lu.points, lu.on_campus_points,
                EXISTS (SELECT 1 FROM trip_replays tr
                        WHERE tr.source_trip_id = t.trip_id AND tr.ended_at IS NULL) AS replaying
         FROM trips t
         JOIN vehicles v ON v.vehicle_id = t.vehicle_id
         LEFT JOIN taptrace_devices d ON d.device_id = t.device_id
         LEFT JOIN routes r ON r.route_id = t.route_id
         JOIN LATERAL (
             SELECT COUNT(*)::int AS points,
                    (COUNT(*) FILTER (WHERE ${ON_CAMPUS}))::int AS on_campus_points
             FROM location_updates WHERE trip_id = t.trip_id
         ) lu ON lu.points >= 2
         WHERE ${REPLAYABLE}
         ORDER BY t.start_time DESC
         LIMIT $1`,
        [limit]
    );
    return result.rows;
}

/** Everything the maps need to show a recorded trip again. */
export interface SourceTrip {
    trip_id: string;
    start_time: Date;
    end_time: Date;
    plate_number: string;
    vehicle_type: string;
    capacity: number;
    route_id: string | null;
    route_name: string | null;
    driver_name: string;
    device_code: string | null;
}

export async function findReplayableTrip(tripId: string): Promise<SourceTrip | undefined> {
    const result = await query<SourceTrip>(
        `SELECT t.trip_id, t.start_time, t.end_time,
                v.plate_number, v.vehicle_type, v.capacity,
                t.route_id, r.route_name,
                COALESCE(u.full_name, u.username) AS driver_name,
                d.device_code
         FROM trips t
         JOIN vehicles v ON v.vehicle_id = t.vehicle_id
         JOIN users u ON u.user_id = t.driver_id
         LEFT JOIN routes r ON r.route_id = t.route_id
         LEFT JOIN taptrace_devices d ON d.device_id = t.device_id
         WHERE t.trip_id = $1 AND ${REPLAYABLE}`,
        [tripId]
    );
    return result.rows[0];
}

/** The trip's recorded positions in time order, as offsets from its start. */
export async function findTripPoints(tripId: string): Promise<ReplayPoint[]> {
    const result = await query<ReplayPoint>(
        `SELECT lu.latitude AS lat, lu.longitude AS lng,
                GREATEST(0, EXTRACT(EPOCH FROM lu.recorded_at - t.start_time) * 1000)::float8 AS offset_ms
         FROM location_updates lu
         JOIN trips t ON t.trip_id = lu.trip_id
         WHERE lu.trip_id = $1
         ORDER BY lu.recorded_at
         LIMIT 50000`,
        [tripId]
    );
    return result.rows;
}

export interface ReplayRow {
    replay_id: string;
    source_trip_id: string;
    started_at: Date;
    started_by_name: string | null;
}

export async function findRunningReplays(): Promise<ReplayRow[]> {
    const result = await query<ReplayRow>(
        `SELECT tr.replay_id, tr.source_trip_id, tr.started_at,
                COALESCE(u.full_name, u.username) AS started_by_name
         FROM trip_replays tr
         LEFT JOIN users u ON u.user_id = tr.started_by
         WHERE tr.ended_at IS NULL
         ORDER BY tr.started_at`
    );
    return result.rows;
}

/** undefined = this trip is already being replayed (the unique index said so). */
export async function insertReplay(
    sourceTripId: string,
    startedBy: string
): Promise<ReplayRow | undefined> {
    const result = await query<ReplayRow>(
        `INSERT INTO trip_replays (source_trip_id, started_by)
         VALUES ($1, $2)
         ON CONFLICT (source_trip_id) WHERE ended_at IS NULL DO NOTHING
         RETURNING replay_id, source_trip_id, started_at,
                   (SELECT COALESCE(full_name, username) FROM users WHERE user_id = $2) AS started_by_name`,
        [sourceTripId, startedBy]
    );
    return result.rows[0];
}

/** false = no running replay with this id. */
export async function endReplay(replayId: string, endedBy: string): Promise<boolean> {
    const result = await query(
        `UPDATE trip_replays SET ended_at = now(), ended_by = $2
         WHERE replay_id = $1 AND ended_at IS NULL`,
        [replayId, endedBy]
    );
    return (result.rowCount ?? 0) > 0;
}
