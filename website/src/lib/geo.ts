// Small map geometry helpers for the live map: where the campus is, how far a point
// is from it, and how to write coordinates and distances for people.

// The campus fence, as [south, west] and [north, east]. Every MovIO map is held inside
// it. The same corners are written in dashboard/src/components/map/campus.ts and
// mobile/lib/features/tracking/data/campus_geo.dart: change them together.
export const CAMPUS_SOUTH_WEST: [number, number] = [7.28887, 5.10894]
export const CAMPUS_NORTH_EAST: [number, number] = [7.31914, 5.15525]

const EARTH_RADIUS_M = 6_371_000
const toRad = (deg: number) => (deg * Math.PI) / 180

export function isOnCampus(lat: number, lng: number): boolean {
    return (
        lat >= CAMPUS_SOUTH_WEST[0] &&
        lat <= CAMPUS_NORTH_EAST[0] &&
        lng >= CAMPUS_SOUTH_WEST[1] &&
        lng <= CAMPUS_NORTH_EAST[1]
    )
}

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
    // The closest point of a box to an outside point is the point clamped into the box.
    const nearestLat = Math.min(Math.max(lat, CAMPUS_SOUTH_WEST[0]), CAMPUS_NORTH_EAST[0])
    const nearestLng = Math.min(Math.max(lng, CAMPUS_SOUTH_WEST[1]), CAMPUS_NORTH_EAST[1])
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
