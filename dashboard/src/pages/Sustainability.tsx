import { useState, type FormEvent } from 'react'
import { getRidershipReport } from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { StatTile } from '../components/ui/StatTile'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'

// No backend field exists yet for this figure - a real fuel-consumption number
// from FUTA's Transport Unit is still an open item (CLAUDE.md §16). Rather than
// invent a plausible-sounding default (which would pass a guess off as a
// confirmed number), this starts blank and the admin enters a working estimate,
// kept in this browser.
const FUEL_PER_TRIP_KEY = 'movio_fuel_per_trip_estimate'

function readStoredEstimate(): number | null {
    const raw = localStorage.getItem(FUEL_PER_TRIP_KEY)
    if (!raw) return null
    const parsed = Number(raw)
    return Number.isFinite(parsed) && parsed > 0 ? parsed : null
}

// One ride = one boarding, so the all-time daily report adds up to the total.
async function loadRideCount(): Promise<number> {
    const rows = await getRidershipReport('day')
    return rows.reduce((sum, row) => sum + row.boarding_count, 0)
}

export default function Sustainability() {
    const { data: rides, error } = useResource(
        loadRideCount,
        'Could not load ridership data for this estimate.'
    )
    const showSnackbar = useSnackbar()
    const [fuelPerRide, setFuelPerRide] = useState<number | null>(readStoredEstimate)
    const [draft, setDraft] = useState(() => readStoredEstimate()?.toString() ?? '')

    function handleSave(event: FormEvent) {
        event.preventDefault()
        const parsed = Number(draft)
        if (!Number.isFinite(parsed) || parsed <= 0) {
            showSnackbar('Enter a number of litres above zero.', 'error')
            return
        }
        localStorage.setItem(FUEL_PER_TRIP_KEY, String(parsed))
        setFuelPerRide(parsed)
        showSnackbar('Estimate saved on this device.')
    }

    const litres = rides != null && fuelPerRide != null ? rides * fuelPerRide : null

    return (
        <Page
            title="Sustainability"
            description="Estimated fuel saved by rides taken through MovIO instead of private vehicles."
            narrow
        >
            {error && <Banner>{error}</Banner>}

            <Card className="p-6">
                <div className="flex flex-wrap items-center justify-between gap-2">
                    <p className="text-on-surface-variant">Estimated fuel saved</p>
                    <StatusChip tone="warning">Estimate · pending confirmed fuel data</StatusChip>
                </div>
                {litres != null ? (
                    <p className="text-primary mt-2 text-6xl font-semibold tracking-tight">
                        {litres.toLocaleString(undefined, { maximumFractionDigits: 1 })}
                        <span className="ml-2 text-2xl font-medium">litres</span>
                    </p>
                ) : (
                    <p className="text-on-surface-variant mt-3 text-lg">
                        Enter an estimated fuel figure below to see this number.
                    </p>
                )}
            </Card>

            {/* The whole method, on screen, so the number can be checked by hand. */}
            <div className="grid gap-4 sm:grid-cols-2">
                <StatTile
                    label="Rides recorded"
                    value={rides?.toLocaleString() ?? '—'}
                    note="Every boarding since the system started"
                />
                <StatTile
                    label="× Litres saved per ride"
                    value={fuelPerRide?.toLocaleString() ?? '—'}
                    note="Entered by an admin, not measured"
                />
            </div>

            <Card className="p-6">
                <form onSubmit={handleSave} noValidate className="flex flex-wrap items-end gap-3">
                    <div className="w-64">
                        <TextField
                            label="Litres saved per ride"
                            type="number"
                            min="0"
                            step="0.1"
                            value={draft}
                            onChange={(e) => setDraft(e.target.value)}
                        />
                    </div>
                    <Button type="submit" className="mb-0.5">
                        Save estimate
                    </Button>
                </form>
                <p className="text-on-surface-variant mt-3 text-xs leading-relaxed">
                    Replace this with a confirmed figure from FUTA&apos;s Transport Unit when one is
                    available. It is saved in this browser only.
                </p>
            </Card>
        </Page>
    )
}
