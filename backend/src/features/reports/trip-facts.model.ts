import { query } from '../../config/db';
import type { Trip, VehicleType } from '../../types';

// What was measured on each trip. The trip screen and every report read the same
// query, so a trip's distance is the same wherever it is shown.
export interface TripFacts {
    trip_id: string;
    status: Trip['status'];
    start_time: Date;
    end_time: Date | null;
    route_name: string | null;
    vehicle_id: string;
    plate_number: string;
    vehicle_type: VehicleType;
    capacity: number;
    boardings: number;
    peak_aboard: number; // most passengers aboard at one moment
    positions: number; // GPS points received
    distance_km: number; // along those points, see below
}

// GPS distance rules. A stationary receiver drifts a few metres between readings, so
// steps under 10 m are not counted. A step that would need more than 100 km/h
// (28 m/s) over at least one 5 s reporting interval is a bad fix, so it is skipped.
// Both errors make the figure a little low rather than inflated.
const MIN_STEP_M = 10;
const MAX_SPEED_MS = 28;
const REPORT_INTERVAL_S = 5;

/** Trips started at or after `since`; or only `tripId` when given. */
export async function findTripFacts(since: Date, tripId?: string): Promise<TripFacts[]> {
    const result = await query<TripFacts>(
        `WITH chosen AS (
            SELECT * FROM trips
            WHERE start_time >= $1
              -- Reports leave simulated trips out; one trip asked for by id is always shown.
              AND (($2::uuid IS NULL AND NOT is_simulated) OR trip_id = $2)
        ),
        points AS (
            SELECT l.trip_id, l.recorded_at,
                   l.latitude::float8 AS lat, l.longitude::float8 AS lng,
                   LAG(l.latitude::float8) OVER w AS prev_lat,
                   LAG(l.longitude::float8) OVER w AS prev_lng,
                   LAG(l.recorded_at) OVER w AS prev_at
            FROM location_updates l
            JOIN chosen c ON c.trip_id = l.trip_id
            WINDOW w AS (PARTITION BY l.trip_id ORDER BY l.recorded_at)
        ),
        steps AS (
            -- great-circle (haversine) length of each step, in metres
            SELECT trip_id,
                   2 * 6371000 * asin(sqrt(
                       power(sin(radians(lat - prev_lat) / 2), 2) +
                       cos(radians(prev_lat)) * cos(radians(lat)) *
                       power(sin(radians(lng - prev_lng) / 2), 2)
                   )) AS metres,
                   EXTRACT(EPOCH FROM recorded_at - prev_at)::float8 AS seconds
            FROM points
        ),
        gps AS (
            SELECT trip_id,
                   COUNT(*)::int AS positions,
                   COALESCE(SUM(metres) FILTER (
                       WHERE metres >= $3
                         AND metres <= $4::float8 * GREATEST(seconds, $5::float8)
                   ), 0) / 1000 AS distance_km
            FROM steps
            GROUP BY trip_id
        ),
        riders AS (
            -- At the moment each person boarded, how many were aboard? The largest
            -- answer is the trip's peak.
            SELECT b.trip_id,
                   COUNT(*)::int AS boardings,
                   MAX((
                       SELECT COUNT(*) FROM boarding_events o
                       WHERE o.trip_id = b.trip_id
                         AND o.boarded_at <= b.boarded_at
                         AND (o.alighted_at IS NULL OR o.alighted_at > b.boarded_at)
                   ))::int AS peak_aboard
            FROM boarding_events b
            JOIN chosen c ON c.trip_id = b.trip_id
            GROUP BY b.trip_id
        )
        SELECT c.trip_id, c.status, c.start_time, c.end_time, r.route_name,
               v.vehicle_id, v.plate_number, v.vehicle_type, v.capacity,
               COALESCE(riders.boardings, 0) AS boardings,
               COALESCE(riders.peak_aboard, 0) AS peak_aboard,
               COALESCE(gps.positions, 0) AS positions,
               COALESCE(gps.distance_km, 0) AS distance_km
        FROM chosen c
        JOIN vehicles v ON v.vehicle_id = c.vehicle_id
        LEFT JOIN routes r ON r.route_id = c.route_id
        LEFT JOIN gps ON gps.trip_id = c.trip_id
        LEFT JOIN riders ON riders.trip_id = c.trip_id
        ORDER BY c.start_time`,
        [since, tripId ?? null, MIN_STEP_M, MAX_SPEED_MS, REPORT_INTERVAL_S]
    );
    return result.rows;
}
