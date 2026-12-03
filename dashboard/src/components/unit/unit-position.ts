import type { FleetUnit } from '../../lib/api'
import { distanceToCampusMetres } from '../../lib/geo'

// How far the unit's last known position is outside the campus fence, in metres, or null
// when it is inside or has no position yet. Only a unit on a trip has a position.
export function offCampusBy(fleet: FleetUnit | undefined): number | null {
    const pos = fleet?.last_position
    if (!pos) return null
    const metres = distanceToCampusMetres(pos.latitude, pos.longitude)
    return metres > 0 ? metres : null
}
