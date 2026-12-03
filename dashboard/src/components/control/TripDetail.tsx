import { useState, type ReactNode } from 'react'
import { FlaskConical, Phone, TriangleAlert, Users } from 'lucide-react'
import {
    endTrip,
    setTripRoute,
    type ActiveTrip,
    type RouteRecord,
    type TripDetail as Trip,
    type TripPassenger,
} from '../../lib/api'
import { ComplaintItem } from '../ComplaintItem'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { SelectField } from '../ui/Field'
import { Occupancy } from '../ui/Occupancy'
import { LoadingRows } from '../ui/States'
import { StatusChip } from '../ui/StatusChip'
import { PanelHeader } from './PanelHeader'
import { StopLine } from './StopLine'
import { useSnackbar } from '../../hooks/useSnackbar'
import { isOnCampus } from '../map/campus'
import {
    formatClock,
    formatDateTime,
    formatDuration,
    formatElapsed,
    formatNumber,
    timeAgo,
} from '../../lib/format'
import { FRESHNESS_LABEL, freshnessOf } from '../../lib/freshness'
import { formatCoords } from '../../lib/geo'
import { TRIP_STATUS } from '../../lib/trip'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'

export function TripDetail({
    trip,
    live,
    routes,
    error,
    now,
    onBack,
    onChanged,
    onShowRoute,
}: {
    trip: Trip | null
    live: ActiveTrip | undefined // current position, while ongoing
    routes: RouteRecord[]
    error: string | null
    now: number
    onBack: () => void
    onChanged: () => Promise<void>
    onShowRoute: (routeId: string) => void
}) {
    const showSnackbar = useSnackbar()
    const [confirmEnd, setConfirmEnd] = useState(false)
    const [busy, setBusy] = useState(false)

    if (!trip) {
        return (
            <>
                <PanelHeader title="Trip" onBack={onBack} />
                {error ? <Banner className="m-5">{error}</Banner> : <LoadingRows />}
            </>
        )
    }

    const ongoing = trip.status === 'active'
    const meta = TRIP_STATUS[trip.status]
    const aboard = trip.passengers.filter((p) => !p.alighted_at)
    // The live feed is newer than the last full load of the trip.
    const aboardCount = live?.passenger_count ?? aboard.length
    const lastPoint = trip.path[trip.path.length - 1]
    const lastAt = live?.last_location_at ?? lastPoint?.recorded_at ?? null
    const latitude = live?.latitude ?? lastPoint?.latitude
    const longitude = live?.longitude ?? lastPoint?.longitude
    const offCampus = latitude != null && longitude != null && !isOnCampus(latitude, longitude)

    // Runs a change, reloads, and reports what happened.
    async function change(action: () => Promise<unknown>, done: string) {
        setBusy(true)
        try {
            await action()
            await onChanged()
            showSnackbar(done)
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not do that.', 'error')
        } finally {
            setBusy(false)
        }
    }

    return (
        <>
            <PanelHeader
                title={<span className="font-mono">{trip.plate_number}</span>}
                subtitle={`${VEHICLE_TYPE_LABEL[trip.vehicle_type]} · started ${formatDateTime(trip.start_time)}`}
                onBack={onBack}
            >
                <span className="flex flex-col items-end gap-1.5">
                    <StatusChip tone={meta.tone} icon={meta.icon}>
                        {meta.label}
                    </StatusChip>
                    {trip.is_simulated && (
                        <StatusChip tone="warning" icon={FlaskConical}>
                            Simulated
                        </StatusChip>
                    )}
                </span>
            </PanelHeader>

            {error && <Banner className="mx-5 mt-4">{error}</Banner>}
            {ongoing && offCampus && (
                <Banner tone="warning" className="mx-5 mt-4">
                    Its last position is off campus.
                </Banner>
            )}

            <Block title={ongoing ? 'Now' : 'Summary'}>
                {ongoing && (
                    <div className="mb-4">
                        <p className="text-on-surface-variant mb-1.5 text-xs">Seats taken</p>
                        <Occupancy count={aboardCount} capacity={trip.capacity} />
                    </div>
                )}
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <Fact label="Boardings">{trip.boardings}</Fact>
                    <Fact label="Most aboard at once">
                        {trip.peak_aboard} of {trip.capacity}
                    </Fact>
                    <Fact label={ongoing ? 'Running for' : 'Duration'}>
                        {ongoing
                            ? formatDuration(trip.start_time, now)
                            : trip.end_time
                              ? formatElapsed(trip.start_time, trip.end_time)
                              : '—'}
                    </Fact>
                    <Fact label="Distance by GPS">
                        {trip.positions < 2 ? '—' : `${formatNumber(trip.distance_km, 2)} km`}
                    </Fact>
                    <Fact label={ongoing ? 'Last position' : 'Ended'}>
                        {ongoing
                            ? lastAt
                                ? `${FRESHNESS_LABEL[freshnessOf(lastAt, now)]} · ${timeAgo(lastAt, now)}`
                                : 'None yet'
                            : trip.end_time
                              ? formatDateTime(trip.end_time)
                              : '—'}
                    </Fact>
                    <Fact label="Positions received">{trip.positions}</Fact>
                    <Fact label="Coordinates">
                        {latitude != null && longitude != null ? (
                            <span className="font-mono">{formatCoords(latitude, longitude)}</span>
                        ) : (
                            'None yet'
                        )}
                    </Fact>
                </dl>
            </Block>

            <Block title="Destination and route">
                {trip.route_stops ? (
                    <>
                        <div className="mb-3 flex items-baseline justify-between gap-3">
                            <p className="font-medium break-words">{trip.route_name}</p>
                            <Button
                                size="sm"
                                variant="text"
                                onClick={() => onShowRoute(trip.route_id!)}
                            >
                                View route
                            </Button>
                        </div>
                        <StopLine stops={trip.route_stops} />
                    </>
                ) : (
                    <p className="text-on-surface-variant">
                        No route set, so the destination is unknown.
                    </p>
                )}
                <div className="mt-4">
                    <SelectField
                        label={trip.route_id ? 'Change the route' : 'Set the route'}
                        value={trip.route_id ?? ''}
                        disabled={busy}
                        onChange={(e) =>
                            change(
                                () => setTripRoute(trip.trip_id, e.target.value || null),
                                'Route updated.'
                            )
                        }
                    >
                        <option value="">No route</option>
                        {routes
                            .filter((r) => r.is_active || r.route_id === trip.route_id)
                            .map((r) => (
                                <option key={r.route_id} value={r.route_id}>
                                    {r.route_name}
                                </option>
                            ))}
                    </SelectField>
                </div>
            </Block>

            <Block title="Driver and unit">
                <dl className="grid grid-cols-2 gap-x-4 gap-y-3">
                    <Fact label="Driver">{trip.driver_name}</Fact>
                    <Fact label="TapTrace unit">
                        <span className="font-mono">{trip.device_code ?? '—'}</span>
                    </Fact>
                </dl>
                {trip.driver_phone && (
                    <a
                        href={`tel:${trip.driver_phone}`}
                        className="text-primary mt-2 inline-flex min-h-11 items-center gap-1.5 rounded font-medium hover:underline lg:mt-3 lg:min-h-0"
                    >
                        <Phone className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="font-mono">{trip.driver_phone}</span>
                    </a>
                )}
            </Block>

            <Passengers passengers={trip.passengers} ongoing={ongoing} />

            {trip.complaints.length > 0 && (
                <Block title={`Complaints (${trip.complaints.length})`} flush>
                    <ul className="divide-outline-variant divide-y">
                        {trip.complaints.map((c) => (
                            <ComplaintItem
                                key={c.complaint_id}
                                complaint={c}
                                onChanged={onChanged}
                            />
                        ))}
                    </ul>
                </Block>
            )}

            {ongoing && (
                <div className="px-5 py-4">
                    <Button variant="dangerText" onClick={() => setConfirmEnd(true)} loading={busy}>
                        End this trip
                    </Button>
                    <p className="text-on-surface-variant mt-1 flex gap-1.5 text-xs">
                        <TriangleAlert className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        For a trip left running. Normally the driver ends it on the unit.
                    </p>
                </div>
            )}

            {confirmEnd && (
                <Dialog
                    title={`End the trip of ${trip.plate_number}?`}
                    description="Everyone still aboard is marked as alighted now. The TapTrace unit is not told: the driver may need to press the trip button twice to start the next trip."
                    submitLabel="End trip"
                    destructive
                    onClose={() => setConfirmEnd(false)}
                    onSubmit={() => {
                        setConfirmEnd(false)
                        change(() => endTrip(trip.trip_id), 'Trip ended.')
                    }}
                />
            )}
        </>
    )
}

// Who is aboard, and who has already got off.
function Passengers({ passengers, ongoing }: { passengers: TripPassenger[]; ongoing: boolean }) {
    const aboard = passengers.filter((p) => !p.alighted_at)
    const left = passengers.filter((p) => p.alighted_at)

    if (passengers.length === 0) {
        return (
            <Block title="Passengers">
                <p className="text-on-surface-variant flex items-center gap-2">
                    <Users className="h-4 w-4" aria-hidden="true" />
                    No one {ongoing ? 'has boarded yet' : 'boarded'}.
                </p>
            </Block>
        )
    }

    return (
        <>
            {ongoing && (
                <Block title={`Aboard now (${aboard.length})`} flush>
                    {aboard.length === 0 ? (
                        <p className="text-on-surface-variant px-5 pb-4">Everyone has got off.</p>
                    ) : (
                        <PassengerRows passengers={aboard} />
                    )}
                </Block>
            )}
            {(!ongoing || left.length > 0) && (
                <Block
                    title={
                        ongoing ? `Got off (${left.length})` : `Passengers (${passengers.length})`
                    }
                    flush
                >
                    <PassengerRows passengers={ongoing ? left : passengers} />
                </Block>
            )}
        </>
    )
}

function PassengerRows({ passengers }: { passengers: TripPassenger[] }) {
    return (
        <ul className="divide-outline-variant divide-y">
            {passengers.map((p) => (
                <li
                    key={p.event_id}
                    className="flex items-baseline justify-between gap-3 px-5 py-2"
                >
                    <span className="min-w-0">
                        <span className="block truncate">{p.passenger_name}</span>
                        {p.matric_no && (
                            <span className="text-on-surface-variant font-mono text-xs">
                                {p.matric_no}
                            </span>
                        )}
                    </span>
                    <span className="text-on-surface-variant shrink-0 text-right text-xs">
                        <span className="font-mono">{formatClock(p.boarded_at)}</span>
                        {p.alighted_at &&
                            (p.aboard_until_end ? (
                                <span className="block">aboard to the end</span>
                            ) : (
                                <>
                                    {' → '}
                                    <span className="font-mono">{formatClock(p.alighted_at)}</span>
                                </>
                            ))}
                    </span>
                </li>
            ))}
        </ul>
    )
}

function Block({
    title,
    flush,
    children,
}: {
    title: string
    flush?: boolean
    children: ReactNode
}) {
    return (
        <section className="border-outline-variant border-b">
            <h3 className="text-on-surface-variant px-5 pt-4 pb-2 text-xs font-semibold">
                {title}
            </h3>
            <div className={flush ? 'pb-1' : 'px-5 pb-4'}>{children}</div>
        </section>
    )
}

function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-on-surface-variant text-xs">{label}</dt>
            <dd className="break-words">{children}</dd>
        </div>
    )
}
