import { useCallback, useEffect, useMemo, useState, type FormEvent } from 'react'
import { Link } from 'react-router-dom'
import { CreditCard, FlaskConical, Play, Square } from 'lucide-react'
import {
    endSimulation,
    getDevices,
    getRoutes,
    getSimulator,
    getVehicles,
    simulateTap,
    startSimulation,
    type SimulatedTapOutcome,
    type Simulation,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { SelectField, TextField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { Section } from '../components/ui/Section'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { formatCoords } from '../lib/geo'
import { formatDateTime } from '../lib/format'

// The bench cards (CLAUDE.md §6), for one-click taps. Any UID can be typed too.
const BENCH_CARDS = ['C137606A', '61F3FFB0', '42C7D605', '0E7B322318FE24']
const POLL_MS = 2500

/**
 * Local testing only. Drives a vehicle along a route and taps cards on it, through the
 * same backend rules as a real TapTrace reader. The backend must run with
 * SIMULATOR_ENABLED=true; the deployed one never does.
 */
export default function Simulator() {
    const {
        data: state,
        error,
        refresh,
    } = useResource(getSimulator, 'Could not reach the simulator.')
    useEffect(() => {
        const timer = setInterval(refresh, POLL_MS)
        return () => clearInterval(timer)
    }, [refresh])

    return (
        <Page
            title="Simulator"
            description="Simulated trips for local testing. They never count as real service."
            narrow
        >
            {error && <Banner>{error}</Banner>}
            {!state ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : !state.enabled ? (
                <Card>
                    <EmptyState icon={FlaskConical} title="The simulator is off on this server">
                        Start a local backend with SIMULATOR_ENABLED=true in backend/.env. Never set
                        it on the deployed backend.
                    </EmptyState>
                </Card>
            ) : (
                <>
                    <Banner tone="warning">
                        Simulated trips are saved like real ones and marked SIM. Analytics, Finance,
                        Sustainability and the public website leave them out. Taps use real cards
                        and <strong>charge real credits</strong>. Watch the vehicles in the{' '}
                        <Link to="/" className="underline">
                            Control Room
                        </Link>
                        .
                    </Banner>
                    <StartForm
                        busyDeviceIds={state.runs.map((r) => r.device_id)}
                        onStarted={refresh}
                    />
                    <Section
                        title="Running"
                        description={`A position is saved every ${state.interval_seconds} s. Vehicles drive to the destination and back until you end the trip.`}
                    >
                        {state.runs.length === 0 ? (
                            <p className="text-on-surface-variant text-sm">
                                Nothing running. Start a simulated trip above.
                            </p>
                        ) : (
                            <div className="space-y-3">
                                {state.runs.map((run) => (
                                    <RunCard key={run.trip_id} run={run} onChanged={refresh} />
                                ))}
                            </div>
                        )}
                    </Section>
                </>
            )}
        </Page>
    )
}

// Why a unit can't start a simulated trip: the same checks as a real reader's trip
// start (CLAUDE.md §9.3). null = ready.
function unitProblem(unit: TapTraceDevice, vehicle: Vehicle | undefined, running: boolean) {
    if (running) return 'already running'
    if (!unit.vehicle_id || !vehicle) return 'no vehicle'
    if (!vehicle.is_active) return 'vehicle deactivated'
    if (!vehicle.assigned_driver_id) return 'vehicle has no driver'
    return null
}

function StartForm({
    busyDeviceIds,
    onStarted,
}: {
    busyDeviceIds: string[]
    onStarted: () => void
}) {
    const loadOptions = useCallback(
        () => Promise.all([getDevices(), getVehicles(), getRoutes()]),
        []
    )
    const { data } = useResource(loadOptions, 'Could not load TapTrace units, vehicles and routes.')
    const showSnackbar = useSnackbar()
    const [deviceId, setDeviceId] = useState('')
    const [routeId, setRouteId] = useState('') // '' = the vehicle's usual route
    const [speed, setSpeed] = useState('20')
    const [busy, setBusy] = useState(false)

    const [devices, vehicles, routes] = data ?? [[], [], []]
    // Only registered units can work, real or simulated.
    const units = useMemo(
        () =>
            devices
                .filter((d) => d.status === 'registered')
                .map((unit) => {
                    const vehicle = vehicles.find((v) => v.vehicle_id === unit.vehicle_id)
                    const problem = unitProblem(
                        unit,
                        vehicle,
                        busyDeviceIds.includes(unit.device_id)
                    )
                    return { unit, vehicle, problem }
                }),
        [devices, vehicles, busyDeviceIds]
    )
    const chosen = units.find((u) => u.unit.device_id === deviceId)
    const activeRoutes = routes.filter((r) => r.is_active)

    async function submit(event: FormEvent) {
        event.preventDefault()
        setBusy(true)
        try {
            const run = await startSimulation({
                device_id: deviceId,
                route_id: routeId || undefined,
                speed_kmh: Number(speed),
            })
            showSnackbar(`${run.device_code} on ${run.plate_number} is driving ${run.route_name}`)
            setDeviceId('')
            onStarted()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not start.', 'error')
        } finally {
            setBusy(false)
        }
    }

    return (
        <Section
            title="Start a simulated trip"
            description="Pick a registered TapTrace unit. Its vehicle, driver and usual route come from Fleet, as for the real reader."
        >
            {data && units.length === 0 ? (
                <p className="text-on-surface-variant text-sm">
                    No registered TapTrace unit. Register one and give it a vehicle in{' '}
                    <Link to="/fleet" className="underline">
                        Fleet
                    </Link>
                    .
                </p>
            ) : (
                <form
                    onSubmit={submit}
                    className="grid gap-4 sm:grid-cols-[1fr_1fr_7rem_auto] sm:items-end"
                >
                    <SelectField
                        label="TapTrace unit"
                        value={deviceId}
                        onChange={(e) => setDeviceId(e.target.value)}
                        required
                    >
                        <option value="">Choose…</option>
                        {units.map(({ unit, vehicle, problem }) => (
                            <option
                                key={unit.device_id}
                                value={unit.device_id}
                                disabled={!!problem}
                            >
                                {unit.device_code}
                                {vehicle ? ` · ${vehicle.plate_number}` : ''}
                                {problem ? ` (${problem})` : ` · ${vehicle?.driver_name}`}
                            </option>
                        ))}
                    </SelectField>
                    <SelectField
                        label="Route"
                        value={routeId}
                        onChange={(e) => setRouteId(e.target.value)}
                    >
                        <option value="">
                            {chosen?.vehicle?.default_route_name
                                ? `Usual: ${chosen.vehicle.default_route_name}`
                                : 'Usual route (none set)'}
                        </option>
                        {activeRoutes.map((r) => (
                            <option key={r.route_id} value={r.route_id}>
                                {r.route_name}
                                {r.path ? '' : ' (no road line: straight between stops)'}
                            </option>
                        ))}
                    </SelectField>
                    <TextField
                        label="Speed (km/h)"
                        type="number"
                        min={5}
                        max={60}
                        value={speed}
                        onChange={(e) => setSpeed(e.target.value)}
                        required
                    />
                    <Button type="submit" icon={Play} loading={busy} disabled={!deviceId}>
                        Start
                    </Button>
                </form>
            )}
        </Section>
    )
}

function describeTap(uid: string, outcome: SimulatedTapOutcome): string {
    if (outcome.kind === 'repeat') {
        return `${uid}: ignored, same card within ${outcome.window_seconds} s`
    }
    const { result } = outcome
    if (result.success) {
        const who = result.student_name ?? 'card'
        return `${uid}: ${who} ${result.action === 'tap_in' ? 'boarded (1 credit)' : 'alighted'}`
    }
    return result.reason === 'insufficient_credits'
        ? `${uid}: refused, ${result.student_name ?? 'card'} has no credits`
        : `${uid}: refused, unknown or inactive card`
}

function RunCard({ run, onChanged }: { run: Simulation; onChanged: () => void }) {
    const showSnackbar = useSnackbar()
    const [uid, setUid] = useState('')
    const [taps, setTaps] = useState<string[]>([]) // newest first
    const [busy, setBusy] = useState<'tap' | 'end' | null>(null)

    async function tap(card: string) {
        const clean = card.trim().toUpperCase()
        if (!clean) return
        setBusy('tap')
        try {
            const outcome = await simulateTap(run.trip_id, clean)
            setTaps((list) => [describeTap(clean, outcome), ...list].slice(0, 5))
            setUid('')
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Tap failed.', 'error')
        } finally {
            setBusy(null)
        }
    }

    async function end() {
        setBusy('end')
        try {
            await endSimulation(run.trip_id)
            showSnackbar(`${run.plate_number}: trip ended`)
            onChanged()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not end.', 'error')
            setBusy(null)
        }
    }

    const percent = Math.round(run.progress * 100)

    return (
        <div className="border-outline-variant rounded-xl border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-mono font-medium">
                        {run.device_code} · {run.plate_number}
                    </p>
                    <p className="text-on-surface-variant text-xs">
                        {run.route_name} · {run.speed_kmh} km/h · since{' '}
                        {formatDateTime(run.started_at)}
                    </p>
                </div>
                <Button
                    variant="dangerText"
                    size="sm"
                    icon={Square}
                    loading={busy === 'end'}
                    onClick={end}
                >
                    End trip
                </Button>
            </div>

            <div className="mt-3">
                <div className="text-on-surface-variant mb-1 flex justify-between text-xs">
                    <span>Origin</span>
                    <span>
                        {percent}% · heading to {run.heading_to} · {formatCoords(run.lat, run.lng)}
                    </span>
                    <span>Destination</span>
                </div>
                <div
                    className="bg-surface-container h-2 overflow-hidden rounded-full"
                    role="progressbar"
                    aria-valuenow={percent}
                    aria-valuemin={0}
                    aria-valuemax={100}
                    aria-label="Position along the route"
                >
                    <div className="bg-primary h-full" style={{ width: `${percent}%` }} />
                </div>
            </div>

            <form
                className="mt-4 flex flex-wrap items-end gap-2"
                onSubmit={(e) => {
                    e.preventDefault()
                    void tap(uid)
                }}
            >
                <div className="w-48">
                    <TextField
                        label="Card UID"
                        placeholder="C137606A"
                        value={uid}
                        onChange={(e) => setUid(e.target.value)}
                        pattern="[0-9A-Fa-f]{8,20}"
                        title="8-20 hex characters"
                    />
                </div>
                <Button
                    type="submit"
                    variant="tonal"
                    icon={CreditCard}
                    loading={busy === 'tap'}
                    disabled={!uid}
                >
                    Tap
                </Button>
                {BENCH_CARDS.map((card) => (
                    <Button
                        key={card}
                        variant="outlined"
                        size="sm"
                        className="font-mono"
                        disabled={busy !== null}
                        onClick={() => void tap(card)}
                    >
                        {card}
                    </Button>
                ))}
            </form>
            {taps.length > 0 && (
                <ul className="text-on-surface-variant mt-3 space-y-0.5 font-mono text-xs">
                    {taps.map((line, i) => (
                        <li key={i}>{line}</li>
                    ))}
                </ul>
            )}
        </div>
    )
}
