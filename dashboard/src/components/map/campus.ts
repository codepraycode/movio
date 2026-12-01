// Midpoint of the two stops seeded in backend/db/seed.sql (South Gate
// 7.2999,5.1350 / West Gate 7.3050,5.1400) - real campus coordinates already
// used in this project, not a guess.
export const CAMPUS_CENTER: [number, number] = [7.30245, 5.1375]
export const CAMPUS_ZOOM = 16

export const TILE_URL = 'https://{s}.tile.openstreetmap.org/{z}/{x}/{y}.png'
export const TILE_ATTRIBUTION =
    '&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
