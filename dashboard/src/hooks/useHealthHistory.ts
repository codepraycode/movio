import { useState } from 'react'
import type { TapTraceDevice } from '../lib/api'
import { csqToDbm } from '../components/fleet/health-format'

// One health report, kept for the trend lines.
export interface HealthSample {
    at: string // when the backend got it (health_at)
    dbm: number | null
    sats: number | null
    nfc: number | null
    queue: number | null
}

const KEEP = 60 // an hour of reports at one a minute

// The backend keeps only a unit's LATEST report, so a trend can only be drawn from the
// reports this page has seen since it was opened. A new report is added the first time its
// `health_at` is seen, whether it came from the live socket or from the 5 s reload.
// (State is adjusted during render, React's pattern for "derive from props"; the page
// is keyed by the unit, so one unit's samples never mix with another's.)
export function useHealthHistory(device: TapTraceDevice): HealthSample[] {
    const [samples, setSamples] = useState<HealthSample[]>([])
    const { health, health_at: at } = device
    if (health && at && samples[samples.length - 1]?.at !== at) {
        const sample: HealthSample = {
            at,
            dbm: health.csq === undefined ? null : csqToDbm(health.csq),
            sats: health.sats ?? null,
            nfc: health.nfc ?? null,
            queue: health.q ?? null,
        }
        setSamples([...samples, sample].slice(-KEEP))
    }
    return samples
}
