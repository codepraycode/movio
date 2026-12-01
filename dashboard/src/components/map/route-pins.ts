import { divIcon, type DivIcon } from 'leaflet'

export type PinRole = 'origin' | 'stop' | 'destination'

// "A" is the origin, "B" the destination, numbers are the stops between them.
export function pinLabel(index: number, count: number): string {
    if (index === 0) return 'A'
    return index === count - 1 ? 'B' : String(index)
}

export function pinRole(index: number, count: number): PinRole {
    if (index === 0) return 'origin'
    return index === count - 1 ? 'destination' : 'stop'
}

const cache = new Map<string, DivIcon>()

export function routePin(label: string, role: PinRole, active = false): DivIcon {
    const key = `${label}-${role}-${active}`
    let icon = cache.get(key)
    if (!icon) {
        const activeClass = active ? ' stop-marker--active' : ''
        icon = divIcon({
            html: `<span class="stop-marker stop-marker--${role}${activeClass}">${label}</span>`,
            className: '',
            iconSize: [26, 26],
            iconAnchor: [13, 13],
        })
        cache.set(key, icon)
    }
    return icon
}
