// South Gate area: the middle of the stops used so far (backend/db/seed.sql).
export const CAMPUS_CENTER: [number, number] = [7.30245, 5.1375]
export const CAMPUS_ZOOM = 16

// The campus fence, as [south-west, north-east]. Every MovIO map is held inside it.
// The same corners are written in website/src/pages/LiveMap.tsx and
// mobile/lib/features/tracking/screens/live_map_screen.dart: change them together.
export const CAMPUS_BOUNDS: [[number, number], [number, number]] = [
    [7.28887, 5.10894],
    [7.31914, 5.15525],
]
export const MAX_ZOOM = 19 // OpenStreetMap has no tiles beyond this

export function isOnCampus(lat: number, lng: number): boolean {
    const [[south, west], [north, east]] = CAMPUS_BOUNDS
    return lat >= south && lat <= north && lng >= west && lng <= east
}

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
