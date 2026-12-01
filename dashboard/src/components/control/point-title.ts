import { pinRole } from '../map/route-pins'

export function pointTitle(index: number, count: number): string {
    const role = pinRole(index, count)
    if (role === 'origin') return 'Origin'
    return role === 'destination' ? 'Final destination' : `Stop ${index}`
}
