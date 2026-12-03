import type { RoutePoint } from '../../types';

/**
 * Walking along a route's line. The line is a list of points; a position on it is
 * "metres from the first point". Kept separate from the timers so it is easy to check.
 */

export interface MeasuredPath {
    points: RoutePoint[];
    cumulative: number[]; // metres from the start to each point
    length: number; // total metres
}

/** Great-circle (haversine) distance in metres. */
export function distanceMetres(a: RoutePoint, b: RoutePoint): number {
    const R = 6371000;
    const toRad = (d: number) => (d * Math.PI) / 180;
    const dLat = toRad(b.lat - a.lat);
    const dLng = toRad(b.lng - a.lng);
    const h =
        Math.sin(dLat / 2) ** 2 +
        Math.cos(toRad(a.lat)) * Math.cos(toRad(b.lat)) * Math.sin(dLng / 2) ** 2;
    return 2 * R * Math.asin(Math.sqrt(h));
}

export function measurePath(points: RoutePoint[]): MeasuredPath {
    const cumulative = [0];
    for (let i = 1; i < points.length; i++) {
        cumulative.push(cumulative[i - 1] + distanceMetres(points[i - 1], points[i]));
    }
    return { points, cumulative, length: cumulative[cumulative.length - 1] };
}

/** The point `metres` along the path (clamped to its ends). */
export function pointAt(path: MeasuredPath, metres: number): RoutePoint {
    const { points, cumulative } = path;
    if (metres <= 0) return points[0];
    if (metres >= path.length) return points[points.length - 1];
    let i = 1;
    while (cumulative[i] < metres) i++;
    const segment = cumulative[i] - cumulative[i - 1];
    const t = segment === 0 ? 0 : (metres - cumulative[i - 1]) / segment;
    // Straight-line interpolation is fine over the few metres between drawn points.
    return {
        lat: points[i - 1].lat + (points[i].lat - points[i - 1].lat) * t,
        lng: points[i - 1].lng + (points[i].lng - points[i - 1].lng) * t,
    };
}

/**
 * Moves `step` metres along the path, turning back at either end (a shuttle drives
 * to the destination, then back to the origin). Returns the new place and direction.
 */
export function advance(
    length: number,
    at: number,
    forward: boolean,
    step: number
): { at: number; forward: boolean } {
    if (length === 0) return { at: 0, forward };
    let next = forward ? at + step : at - step;
    let dir = forward;
    // A loop, not an if: one step could in theory cross both ends of a very short route.
    while (next > length || next < 0) {
        if (next > length) {
            next = 2 * length - next;
            dir = false;
        } else {
            next = -next;
            dir = true;
        }
    }
    return { at: next, forward: dir };
}
