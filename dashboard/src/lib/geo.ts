// Map geometry helpers for the Control Room: how far a point is from the campus, and
// how to write coordinates and distances for people. The fence itself is in
// components/map/campus.ts.
import { CAMPUS_BOUNDS } from '../components/map/campus'

const EARTH_RADIUS_M = 6_371_000
const toRad = (deg: number) => (deg * Math.PI) / 180

/** Straight-line distance between two points, in metres (haversine). */
export function distanceMetres(aLat: number, aLng: number, bLat: number, bLng: number): number {
    const dLat = toRad(bLat - aLat)
    const dLng = toRad(bLng - aLng)
    const h =
        Math.sin(dLat / 2) ** 2 + Math.cos(toRad(aLat)) * Math.cos(toRad(bLat)) * Math.sin(dLng / 2) ** 2
    return 2 * EARTH_RADIUS_M * Math.asin(Math.min(1, Math.sqrt(h)))
}

/** How far a point is from the nearest edge of the campus fence; 0 when it is inside. */
export function distanceToCampusMetres(lat: number, lng: number): number {
    const [[south, west], [north, east]] = CAMPUS_BOUNDS
    // The closest point of a box to an outside point is the point clamped into the box.
    const nearestLat = Math.min(Math.max(lat, south), north)
    const nearestLng = Math.min(Math.max(lng, west), east)
    return distanceMetres(lat, lng, nearestLat, nearestLng)
}

/** "7.30374° N, 5.13873° E": five decimals is about one metre, which is as good as the GPS. */
export function formatCoords(lat: number, lng: number): string {
    const ns = lat >= 0 ? 'N' : 'S'
    const ew = lng >= 0 ? 'E' : 'W'
    return `${Math.abs(lat).toFixed(5)}° ${ns}, ${Math.abs(lng).toFixed(5)}° ${ew}`
}

/** "80 m" under a kilometre (rounded to 10 m), "2.3 km" above. */
export function formatDistance(metres: number): string {
    if (metres < 10) return 'under 10 m'
    if (metres < 995) return `${Math.round(metres / 10) * 10} m`
    return `${(metres / 1000).toFixed(1)} km`
}
