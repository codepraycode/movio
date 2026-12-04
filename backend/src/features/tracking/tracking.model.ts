import { query } from '../../config/db';
import { env } from '../../config/env.config';
import type { LocationUpdateRow, ActiveTripRow, PublicActiveTripRow } from './tracking.types';

export async function insertLocationUpdate(
    tripId: string,
    latitude: number,
    longitude: number,
    at?: Date // when the reader took the reading; default: now
): Promise<LocationUpdateRow> {
    const result = await query<LocationUpdateRow>(
        `INSERT INTO location_updates (trip_id, latitude, longitude, recorded_at)
         VALUES ($1, $2, $3, COALESCE($4::timestamptz, now()))
         RETURNING update_id, trip_id, latitude, longitude, recorded_at`,
        [tripId, latitude, longitude, at ?? null]
    );
    return result.rows[0];
}

// passenger_count is live occupancy (boarded, not yet alighted), not total
// boardings - the ridership report is what counts total boardings.
const ACTIVE_TRIP_SELECT = `
    SELECT
        t.trip_id, t.status, t.start_time, t.is_simulated, NULL::text AS replay_of,
        v.plate_number, v.vehicle_type, v.capacity,
        t.route_id, r.route_name,
        COALESCE(u.full_name, u.username) AS driver_name,
        (
            SELECT COUNT(*)::int
            FROM boarding_events be
            WHERE be.trip_id = t.trip_id AND be.alighted_at IS NULL
        ) AS passenger_count,
        lu.latitude, lu.longitude, lu.recorded_at AS last_location_at
    FROM trips t
    JOIN vehicles v ON v.vehicle_id = t.vehicle_id
    JOIN users u ON u.user_id = t.driver_id
    LEFT JOIN routes r ON r.route_id = t.route_id
    LEFT JOIN LATERAL (
        SELECT latitude, longitude, recorded_at
        FROM location_updates
        WHERE trip_id = t.trip_id
        ORDER BY recorded_at DESC
        LIMIT 1
    ) lu ON true
    WHERE t.status = 'active'
`;

export async function findActiveTripsWithLastLocation(): Promise<ActiveTripRow[]> {
    const result = await query<ActiveTripRow>(`${ACTIVE_TRIP_SELECT} ORDER BY t.start_time DESC`);
    return result.rows;
}

// Public variant for the unauthenticated website live map: deliberately omits
// the driver's name (personal staff data shouldn't be exposed on a page anyone
// can load). Everything else - vehicle, route, occupancy, position - is safe to
// show publicly. Kept as a separate SELECT rather than stripping in JS so the
// query never even reads the users name columns for this path.
const PUBLIC_ACTIVE_TRIP_SELECT = `
    SELECT
        t.trip_id, t.status, t.start_time, NULL::text AS replay_of,
        v.plate_number, v.vehicle_type, v.capacity,
        t.route_id, r.route_name,
        (
            SELECT COUNT(*)::int
            FROM boarding_events be
            WHERE be.trip_id = t.trip_id AND be.alighted_at IS NULL
        ) AS passenger_count,
        lu.latitude, lu.longitude, lu.recorded_at AS last_location_at
    FROM trips t
    JOIN vehicles v ON v.vehicle_id = t.vehicle_id
    LEFT JOIN routes r ON r.route_id = t.route_id
    LEFT JOIN LATERAL (
        SELECT latitude, longitude, recorded_at
        FROM location_updates
        WHERE trip_id = t.trip_id
        ORDER BY recorded_at DESC
        LIMIT 1
    ) lu ON true
    WHERE t.status = 'active'
`;

// Simulated trips (dashboard simulator) are shown on the website only while the backend
// runs with SIMULATOR_ENABLED (local testing). Render never sets it, so the deployed
// site never shows a simulation as real tracking.
const PUBLIC_SIMULATED_FILTER = env.SIMULATOR_ENABLED ? '' : 'AND NOT t.is_simulated';

export async function findPublicActiveTrips(): Promise<PublicActiveTripRow[]> {
    const result = await query<PublicActiveTripRow>(
        `${PUBLIC_ACTIVE_TRIP_SELECT} ${PUBLIC_SIMULATED_FILTER} ORDER BY t.start_time DESC`
    );
    return result.rows;
}

/** One active trip in the same shape as the list - the `trip:started` broadcast payload. */
export async function findActiveTripRowById(tripId: string): Promise<ActiveTripRow | undefined> {
    const result = await query<ActiveTripRow>(`${ACTIVE_TRIP_SELECT} AND t.trip_id = $1`, [tripId]);
    return result.rows[0];
}
