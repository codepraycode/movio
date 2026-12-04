import { useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { History, Play, Square } from 'lucide-react'
import { getReplays, startReplay, stopReplay, type RecordedTrip, type Replay } from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Card, Page } from '../components/ui/Page'
import { Section } from '../components/ui/Section'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { useAuth } from '../hooks/useAuth'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { formatDateTime, formatElapsed } from '../lib/format'

const POLL_MS = 5000

/**
 * Recorded trips played again on the live maps (super admin only; the backend checks too).
 * A replay plays a finished real trip exactly as it was recorded, gaps included, on a
 * loop. The maps show it like a live trip; selecting it says "Recorded trip". Nothing is
 * written to trips, so reports and the live counts at the top leave replays out.
 */
export default function Replays() {
    const { user } = useAuth()
    return (
        <Page
            title="Replays"
            description="Recorded trips from real TapTrace units, played again on the live maps."
            narrow
        >
            {user?.is_super_admin ? (
                <ReplayManager />
            ) : (
                <Banner tone="info">Only the super admin can manage replays.</Banner>
            )}
        </Page>
    )
}

function ReplayManager() {
    const { data: state, error, refresh } = useResource(getReplays, 'Could not load replays.')
    useEffect(() => {
        const timer = setInterval(refresh, POLL_MS)
        return () => clearInterval(timer)
    }, [refresh])

    if (!state) {
        return error ? (
            <Banner>{error}</Banner>
        ) : (
            <Card>
                <LoadingRows />
            </Card>
        )
    }

    return (
        <>
            {error && <Banner>{error}</Banner>}
            <Banner tone="info">
                {state.public
                    ? 'Everyone sees replays on the website and app maps, like live vehicles. Selecting one says “Recorded trip”. '
                    : 'Replays are for admins only on this server (REPLAYS_PUBLIC=false). '}
                They never count as trips, riders or fares. Watch them in the{' '}
                <Link to="/" className="underline">
                    Control Room
                </Link>
                .
            </Banner>

            <Section
                title="Playing now"
                description="Each one loops: when the recording ends it starts again as a new trip."
            >
                {state.running.length === 0 ? (
                    <p className="text-on-surface-variant text-sm">
                        Nothing is being replayed. Pick a recorded trip below.
                    </p>
                ) : (
                    <div className="space-y-3">
                        {state.running.map((replay) => (
                            <RunningReplay
                                key={replay.replay_id}
                                replay={replay}
                                onChanged={refresh}
                            />
                        ))}
                    </div>
                )}
            </Section>

            <Section
                title="Recorded trips"
                description="Finished trips from a real TapTrace unit with at least two positions, newest first. Positions outside the campus fence are not drawn on the public maps."
            >
                {state.recordable.length === 0 ? (
                    <EmptyState icon={History} title="No recorded trips yet">
                        A trip appears here once a TapTrace unit has finished one with GPS
                        positions.
                    </EmptyState>
                ) : (
                    <ul className="divide-outline-variant divide-y">
                        {state.recordable.map((trip) => (
                            <RecordedRow key={trip.trip_id} trip={trip} onChanged={refresh} />
                        ))}
                    </ul>
                )}
            </Section>
        </>
    )
}

function RunningReplay({ replay, onChanged }: { replay: Replay; onChanged: () => void }) {
    const showSnackbar = useSnackbar()
    const [busy, setBusy] = useState(false)

    async function stop() {
        setBusy(true)
        try {
            await stopReplay(replay.replay_id)
            showSnackbar(`${replay.plate_number}: replay stopped`)
            onChanged()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not stop.', 'error')
            setBusy(false)
        }
    }

    const percent = Math.min(100, Math.round(replay.progress * 100))

    return (
        <div className="border-outline-variant rounded-xl border p-4">
            <div className="flex flex-wrap items-start justify-between gap-3">
                <div className="min-w-0">
                    <p className="font-mono font-medium">
                        {replay.device_code ?? 'No unit'} · {replay.plate_number}
                    </p>
                    <p className="text-on-surface-variant text-xs">
                        Recorded {formatDateTime(replay.source_start)} ·{' '}
                        {formatElapsed(replay.source_start, replay.source_end)} · {replay.points}{' '}
                        positions
                    </p>
                    <p className="text-on-surface-variant text-xs">
                        Playing since {formatDateTime(replay.started_at)}
                        {replay.started_by_name && ` · by ${replay.started_by_name}`} · round{' '}
                        {replay.loops_completed + 1}
                    </p>
                </div>
                <Button variant="dangerText" size="sm" icon={Square} loading={busy} onClick={stop}>
                    Stop
                </Button>
            </div>
            <div
                className="bg-surface-container mt-3 h-2 overflow-hidden rounded-full"
                role="progressbar"
                aria-valuenow={percent}
                aria-valuemin={0}
                aria-valuemax={100}
                aria-label="Played so far in this round"
            >
                <div className="bg-primary h-full" style={{ width: `${percent}%` }} />
            </div>
        </div>
    )
}

function RecordedRow({ trip, onChanged }: { trip: RecordedTrip; onChanged: () => void }) {
    const showSnackbar = useSnackbar()
    const [busy, setBusy] = useState(false)

    async function play() {
        setBusy(true)
        try {
            await startReplay(trip.trip_id)
            showSnackbar(
                `${trip.plate_number}: replaying the trip of ${formatDateTime(trip.start_time)}`
            )
            onChanged()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not start.', 'error')
        } finally {
            setBusy(false)
        }
    }

    const offCampus = trip.points - trip.on_campus_points

    return (
        <li className="flex flex-wrap items-center justify-between gap-3 py-3">
            <div className="min-w-0">
                <p className="font-medium">
                    {formatDateTime(trip.start_time)} ·{' '}
                    <span className="font-mono">{trip.plate_number}</span>
                    {trip.device_code && (
                        <span className="text-on-surface-variant font-mono">
                            {' '}
                            · {trip.device_code}
                        </span>
                    )}
                </p>
                <p className="text-on-surface-variant text-xs">
                    {formatElapsed(trip.start_time, trip.end_time)} · {trip.points} positions
                    {offCampus > 0 && ` · ${offCampus} off campus`}
                    {trip.route_name && ` · ${trip.route_name}`}
                </p>
            </div>
            {trip.replaying ? (
                <span className="text-on-surface-variant text-sm">Playing</span>
            ) : (
                <Button variant="tonal" size="sm" icon={Play} loading={busy} onClick={play}>
                    Replay
                </Button>
            )}
        </li>
    )
}
