import { query } from '../../config/db';
import type { Route, RoutePoint, RouteStop } from '../../types';

export async function insertRoute(
    routeName: string,
    stops: RouteStop[],
    path: RoutePoint[] | null
): Promise<Route> {
    const result = await query<Route>(
        `INSERT INTO routes (route_name, stops, path)
         VALUES ($1, $2::jsonb, $3::jsonb)
         RETURNING *`,
        [routeName, JSON.stringify(stops), path ? JSON.stringify(path) : null]
    );
    return result.rows[0];
}

export async function listRoutes(): Promise<Route[]> {
    const result = await query<Route>(`SELECT * FROM routes ORDER BY route_name`);
    return result.rows;
}

/** Active routes only — what students see (deactivated routes stay admin-only). */
export async function listActiveRoutes(): Promise<Route[]> {
    const result = await query<Route>(
        `SELECT * FROM routes WHERE is_active = true ORDER BY route_name`
    );
    return result.rows;
}

export async function findRouteById(routeId: string): Promise<Route | undefined> {
    const result = await query<Route>(`SELECT * FROM routes WHERE route_id = $1`, [routeId]);
    return result.rows[0];
}

export interface RoutePatch {
    route_name?: string;
    stops?: RouteStop[];
    // undefined = leave as is, null = clear the line. COALESCE can't tell those
    // apart (it would also turn "clear" into "keep"), so the SQL checks $5.
    path?: RoutePoint[] | null;
    is_active?: boolean;
}

export async function updateRoute(routeId: string, patch: RoutePatch): Promise<Route | undefined> {
    const result = await query<Route>(
        `UPDATE routes SET
            route_name = COALESCE($1, route_name),
            stops = COALESCE($2::jsonb, stops),
            is_active = COALESCE($3, is_active),
            path = CASE WHEN $5::boolean THEN $6::jsonb ELSE path END
         WHERE route_id = $4
         RETURNING *`,
        [
            patch.route_name ?? null,
            patch.stops ? JSON.stringify(patch.stops) : null,
            patch.is_active ?? null,
            routeId,
            patch.path !== undefined,
            patch.path ? JSON.stringify(patch.path) : null,
        ]
    );
    return result.rows[0];
}
