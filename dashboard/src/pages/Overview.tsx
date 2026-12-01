import { useState } from 'react'
import { Bike, Bus, CarTaxiFront, MapPinOff } from 'lucide-react'
import { FleetMap } from '../components/map/FleetMap'
import { Banner } from '../components/ui/Banner'
import { Occupancy } from '../components/ui/Occupancy'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { useFleet } from '../hooks/useFleet'
import { useNow } from '../hooks/useNow'
import type { ActiveTrip, VehicleType } from '../lib/api'
import { formatClock, timeAgo } from '../lib/format'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '../lib/freshness'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'
import { cn } from '../lib/cn'

export default function Overview() {
    const { trips, error } = useFleet()
    const now = useNow()
    const [selectedId, setSelectedId] = useState<string | null>(null)

    return (
        <div className="flex min-h-full flex-col lg:h-full lg:flex-row">
            <title>Fleet Map · MovIO Admin</title>

            <div className="relative h-[60dvh] shrink-0 lg:h-full lg:flex-1 lg:shrink">
                <FleetMap
                    trips={trips ?? []}
                    now={now}
                    selectedId={selectedId}
                    onSelect={setSelectedId}
                />
                {error && (
                    <Banner className="shadow-float absolute top-16 left-3 z-[1000]">
                        {error}
                    </Banner>
                )}
            </div>

            <section
                aria-label="Active vehicles"
                className="bg-surface-lowest border-outline-variant flex flex-col border-t lg:w-88 lg:shrink-0 lg:border-t-0 lg:border-l"
            >
                <div className="border-outline-variant flex items-baseline justify-between border-b px-5 py-4">
                    <h1 className="text-base font-semibold">Active vehicles</h1>
                    <span className="text-on-surface-variant font-mono">
                        {trips?.length ?? '—'}
                    </span>
                </div>

                <div className="min-h-0 flex-1 overflow-y-auto">
                    {trips === null && !error && <LoadingRows rows={3} />}
                    {trips?.length === 0 && (
                        <EmptyState icon={MapPinOff} title="No active trips right now">
                            Trips appear here once a driver starts one.
                        </EmptyState>
                    )}
                    <ul className="divide-outline-variant divide-y">
                        {trips?.map((trip) => (
                            <VehicleRow
                                key={trip.trip_id}
                                trip={trip}
                                now={now}
                                selected={trip.trip_id === selectedId}
                                onSelect={() => setSelectedId(trip.trip_id)}
                            />
                        ))}
                    </ul>
                </div>
            </section>
        </div>
    )
}

const TYPE_ICON: Record<VehicleType, typeof Bus> = {
    bus: Bus,
    cab: CarTaxiFront,
    tricycle: Bike, // closest Lucide glyph; the map marker draws a keke
}

// Matches the marker on the map: same colour, fill and border for each state.
const AVATAR: Record<Freshness, string> = {
    live: 'bg-live text-white',
    delayed: 'border-2 border-delayed text-delayed',
    offline: 'border-2 border-dashed border-offline text-offline',
}

function VehicleRow({
    trip,
    now,
    selected,
    onSelect,
}: {
    trip: ActiveTrip
    now: number
    selected: boolean
    onSelect: () => void
}) {
    const freshness = freshnessOf(trip.last_location_at, now)
    const Icon = TYPE_ICON[trip.vehicle_type] ?? Bus

    return (
        <li className={cn(selected && 'bg-surface-low')}>
            <button
                type="button"
                aria-expanded={selected}
                onClick={onSelect}
                className="hover:bg-surface-low flex w-full items-start gap-3 px-5 py-3.5 text-left transition-colors focus-visible:-outline-offset-2"
            >
                <span
                    className={cn(
                        'flex h-9 w-9 shrink-0 items-center justify-center rounded-full',
                        AVATAR[freshness]
                    )}
                >
                    <Icon className="h-4.5 w-4.5" aria-hidden="true" />
                </span>
                <span className="min-w-0 flex-1">
                    <span className="flex items-baseline justify-between gap-2">
                        <span className="truncate font-mono font-medium">{trip.plate_number}</span>
                        <span className="text-on-surface-variant shrink-0 text-xs">
                            {trip.last_location_at
                                ? `${FRESHNESS_LABEL[freshness]} · ${timeAgo(trip.last_location_at, now)}`
                                : 'No position yet'}
                        </span>
                    </span>
                    <span className="text-on-surface-variant block truncate text-[13px]">
                        {trip.route_name ?? 'No route assigned'}
                    </span>
                    <span className="mt-2 block">
                        <Occupancy count={trip.passenger_count} capacity={trip.capacity} />
                    </span>
                </span>
            </button>

            {selected && (
                <dl className="animate-enter grid grid-cols-2 gap-x-4 gap-y-3 px-5 pt-1 pb-4 pl-17">
                    <Detail label="Driver" value={trip.driver_name} />
                    <Detail label="Type" value={VEHICLE_TYPE_LABEL[trip.vehicle_type]} />
                    <Detail label="Trip started" value={formatClock(trip.start_time)} mono />
                    <Detail
                        label="Last position at"
                        value={trip.last_location_at ? formatClock(trip.last_location_at) : '—'}
                        mono
                    />
                    <div className="col-span-2">
                        <Detail
                            label="Coordinates"
                            value={
                                trip.latitude != null && trip.longitude != null
                                    ? `${trip.latitude.toFixed(5)}, ${trip.longitude.toFixed(5)}`
                                    : '—'
                            }
                            mono
                        />
                    </div>
                </dl>
            )}
        </li>
    )
}

function Detail({ label, value, mono }: { label: string; value: string; mono?: boolean }) {
    return (
        <div className="min-w-0">
            <dt className="text-on-surface-variant text-xs">{label}</dt>
            <dd className={cn('truncate text-[13px]', mono && 'font-mono')}>{value}</dd>
        </div>
    )
}
