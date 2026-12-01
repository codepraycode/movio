// How old a vehicle's last position is, as the one "state language" shared by
// every MovIO map (docs/DESIGN_SYSTEM.md §3).
export type Freshness = 'live' | 'delayed' | 'offline'

// The reader sends a position every 5 s and the report requires it to be visible
// within 10 s, so anything up to 10 s old counts as live.
const LIVE_WITHIN_MS = 10_000
const DELAYED_WITHIN_MS = 30_000

export function freshnessOf(lastFixIso: string | null, now: number): Freshness {
    if (!lastFixIso) return 'offline'
    const age = now - new Date(lastFixIso).getTime()
    if (age <= LIVE_WITHIN_MS) return 'live'
    if (age <= DELAYED_WITHIN_MS) return 'delayed'
    return 'offline'
}

export const FRESHNESS_LABEL: Record<Freshness, string> = {
    live: 'Live',
    delayed: 'Delayed',
    offline: 'Offline',
}
