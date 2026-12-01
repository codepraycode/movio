import { divIcon, type DivIcon } from 'leaflet'
import type { Freshness } from '@/lib/freshness'

// Backend enum, shown to people as Bus, Cab and Keke.
export type VehicleType = 'bus' | 'cab' | 'tricycle'

const svg = (paths: string) =>
    `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${paths}</svg>`

// Same three glyphs as the dashboard (Lucide bus and car, plus a keke).
const GLYPHS: Record<VehicleType, string> = {
    bus: svg(
        '<path d="M8 6v6"/><path d="M15 6v6"/><path d="M2 12h19.6"/><path d="M18 18h3s.5-1.7.8-2.8c.1-.4.2-.8.2-1.2s-.1-.8-.2-1.2l-1.4-5C20.1 6.8 19.1 6 18 6H4a2 2 0 0 0-2 2v10h3"/><circle cx="7" cy="18" r="2"/><path d="M9 18h5"/><circle cx="16" cy="18" r="2"/>'
    ),
    cab: svg(
        '<path d="M19 17h2c.6 0 1-.4 1-1v-3c0-.9-.7-1.7-1.5-1.9C18.7 10.6 16 10 16 10s-1.3-1.4-2.2-2.3c-.5-.4-1.1-.7-1.8-.7H5c-.6 0-1.1.4-1.4.9l-1.4 2.9A3.7 3.7 0 0 0 2 12v4c0 .6.4 1 1 1h2"/><circle cx="7" cy="17" r="2"/><path d="M9 17h6"/><circle cx="17" cy="17" r="2"/>'
    ),
    tricycle: svg(
        '<circle cx="6" cy="18" r="2.5"/><circle cx="18" cy="18" r="2.5"/><path d="M3 13h15.5l1.5 5M5 18h14M11 7h5.5L19 13M7 13V7h4M16 7l-1-3H9L8 7"/>'
    ),
}

export const vehicleGlyph = (type: VehicleType) => GLYPHS[type] ?? GLYPHS.bus

// Markers re-render every second as positions age. Handing Leaflet the same
// icon object for the same look stops it rebuilding the DOM (which would also
// restart the pulse animation).
const cache = new Map<string, DivIcon>()

export function vehicleIcon(type: VehicleType, freshness: Freshness, selected: boolean): DivIcon {
    const key = `${type}-${freshness}-${selected}`
    let icon = cache.get(key)
    if (!icon) {
        const size = selected ? 42 : 34
        const ring = freshness === 'live' ? '<span class="fleet-marker__ring"></span>' : ''
        const selectedClass = selected ? ' fleet-marker--selected' : ''
        icon = divIcon({
            html: `<span class="fleet-marker fleet-marker--${freshness}${selectedClass}">${ring}<span class="fleet-marker__body">${GLYPHS[type] ?? GLYPHS.bus}</span></span>`,
            className: '', // drop Leaflet's default white box
            iconSize: [size, size],
            iconAnchor: [size / 2, size / 2],
        })
        cache.set(key, icon)
    }
    return icon
}
