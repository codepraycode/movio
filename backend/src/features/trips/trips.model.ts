import { query } from '../../config/db';
import type { Trip } from '../../types';
import type { TripDetailRow, TripMonitorRow, TripPassenger, TripPosition } from './trips.types';

export async function findActiveTripByVehicle(vehicleId: string): Promise<Trip | undefined> {
    const result = await query<Trip>(`SELECT * FROM trips WHERE vehicle_id = $1 AND status = 'active'`, [
        vehicleId,
    ]);
    return result.rows[0];
}

/**
 * The trip a vehicle was on at a moment (default: now): started by then, and not yet ended
 * by then. A late record from a reader belongs to the trip that was running when it was made.
 */
export async function findTripByVehicleAt(vehicleId: string, at?: Date): Promise<Trip | undefined> {
    const result = await query<Trip>(
        `SELECT * FROM trips
         WHERE vehicle_id = $1
           AND start_time <= COALESCE($2::timestamptz, now())
           AND (end_time IS NULL OR end_time >= COALESCE($2::timestamptz, now()))
         ORDER BY start_time DESC
         LIMIT 1`,
        [vehicleId, at ?? null]
    );
    return result.rows[0];
}

export async function insertTrip(
    driverId: string,
    vehicleId: string,
    routeId: string | null,
    deviceId: string | null,
    startedAt?: Date, // when the reader's button was pressed; default: now
    isSimulated = false // started from the dashboard Simulator
): Promise<Trip> {
    const result = await query<Trip>(
        `INSERT INTO trips (vehicle_id, driver_id, route_id, device_id, start_time, is_simulated)
         VALUES ($1, $2, $3, $4, COALESCE($5::timestamptz, now()), $6)
         RETURNING *`,
        [vehicleId, driverId, routeId, deviceId, startedAt ?? null, isSimulated]
    );
    return result.rows[0];
}

export async function findTripById(tripId: string): Promise<Trip | undefined> {
    const result = await query<Trip>(`SELECT * FROM trips WHERE trip_id = $1`, [tripId]);
    return result.rows[0];
}

export async function endTrip(tripId: string, endedAt?: Date): Promise<Trip> {
    // Ending a trip also closes the boarding session of anyone still aboard
    // (students who never tapped out) - one statement so the two can't diverge.
    // endedAt is the reader's time for a late record; it never lands before the trip began.
    const result = await query<Trip>(
        `WITH ended AS (
            SELECT GREATEST(COALESCE($2::timestamptz, now()), start_time) AS at
            FROM trips WHERE trip_id = $1
        ),
        closed AS (
            UPDATE boarding_events SET alighted_at = GREATEST((SELECT at FROM ended), boarded_at)
            WHERE trip_id = $1 AND alighted_at IS NULL
        )
        UPDATE trips SET status = 'completed', end_time = (SELECT at FROM ended)
        WHERE trip_id = $1 RETURNING *`,
        [tripId, endedAt ?? null]
    );
    return result.rows[0];
}

/**
 * The latest trips with their passenger counts: the dashboard's Control Room list.
 * Every ongoing trip is included, however old.
 */
export async function listTripsWithPassengerCounts(): Promise<TripMonitorRow[]> {
    const result = await query<TripMonitorRow>(`
        SELECT
            t.trip_id, t.status, t.start_time, t.end_time, t.is_simulated,
            v.plate_number, v.vehicle_type, v.capacity,
            t.route_id, r.route_name,
            r.stops->0->>'name' AS origin_name,
            r.stops->-1->>'name' AS destination_name,
            COALESCE(u.full_name, u.username) AS driver_name,
            -- Active trips: students aboard right now. Completed trips: total riders carried.
            COUNT(be.event_id) FILTER (WHERE t.status <> 'active' OR be.alighted_at IS NULL)::int AS passenger_count,
            COUNT(be.event_id)::int AS total_boardings,
            (SELECT COUNT(*)::int FROM complaints c
             WHERE c.trip_id = t.trip_id AND c.status <> 'resolved') AS unresolved_complaints
        FROM trips t
        JOIN vehicles v ON v.vehicle_id = t.vehicle_id
        JOIN users u ON u.user_id = t.driver_id
        LEFT JOIN routes r ON r.route_id = t.route_id
        LEFT JOIN boarding_events be ON be.trip_id = t.trip_id
        GROUP BY t.trip_id, v.plate_number, v.vehicle_type, v.capacity, r.route_name, r.stops,
                 u.full_name, u.username
        ORDER BY (t.status = 'active') DESC, t.start_time DESC
        LIMIT 100
    `);
    return result.rows;
}

export async function findTripDetail(tripId: string): Promise<TripDetailRow | undefined> {
    const result = await query<TripDetailRow>(
        `SELECT COALESCE(u.full_name, u.username) AS driver_name, u.phone AS driver_phone,
                d.device_code, t.route_id, r.route_name, r.stops AS route_stops, t.is_simulated
         FROM trips t
         JOIN users u ON u.user_id = t.driver_id
         LEFT JOIN taptrace_devices d ON d.device_id = t.device_id
         LEFT JOIN routes r ON r.route_id = t.route_id
         WHERE t.trip_id = $1`,
        [tripId]
    );
    return result.rows[0];
}

/** Everyone who boarded a trip, in boarding order. Admin screens only. */
export async function findTripPassengers(tripId: string): Promise<TripPassenger[]> {
    const result = await query<TripPassenger>(
        `SELECT be.event_id, COALESCE(u.full_name, u.username) AS passenger_name, u.matric_no,
                be.boarded_at, be.alighted_at,
                -- Ending a trip stamps everyone still aboard with the trip's own end time.
                COALESCE(be.alighted_at = t.end_time, false) AS aboard_until_end
         FROM boarding_events be
         JOIN trips t ON t.trip_id = be.trip_id
         JOIN users u ON u.user_id = be.student_id
         WHERE be.trip_id = $1
         ORDER BY be.boarded_at`,
        [tripId]
    );
    return result.rows;
}

/** The path driven: the newest `limit` positions, oldest first. */
export async function findTripPath(tripId: string, limit = 2000): Promise<TripPosition[]> {
    const result = await query<TripPosition>(
        `SELECT latitude, longitude, recorded_at FROM (
            SELECT latitude, longitude, recorded_at FROM location_updates
            WHERE trip_id = $1 ORDER BY recorded_at DESC LIMIT $2
         ) newest
         ORDER BY recorded_at`,
        [tripId, limit]
    );
    return result.rows;
}

export async function setTripRoute(tripId: string, routeId: string | null): Promise<boolean> {
    const result = await query('UPDATE trips SET route_id = $2 WHERE trip_id = $1', [
        tripId,
        routeId,
    ]);
    return (result.rowCount ?? 0) > 0;
}
