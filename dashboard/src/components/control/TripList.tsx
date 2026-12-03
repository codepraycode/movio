import { useState } from 'react'
import { MessageSquare, Radio } from 'lucide-react'
import type { ActiveTrip, TripRow } from '../../lib/api'
import { SearchField } from '../ui/Field'
import { Occupancy } from '../ui/Occupancy'
import { Segmented } from '../ui/Segmented'
import { EmptyState, LoadingRows } from '../ui/States'
import { formatDateTime, formatDuration, formatElapsed, timeAgo } from '../../lib/format'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '../../lib/freshness'
import { cn } from '../../lib/cn'

type Filter = 'ongoing' | 'ended' | 'all'

// A trip started from the Simulator page: never mistake it for a real vehicle.
function SimTag() {
    return (
        <span
            title="Simulated trip (local testing)"
            className="bg-warning-container text-on-warning-container shrink-0 rounded px-1.5 font-mono text-[10px] leading-4 font-semibold"
        >
            SIM
        </span>
    )
}

const DOT: Record<Freshness, string> = {
    live: 'bg-live',
    delayed: 'border-2 border-delayed',
    offline: 'border-2 border-dashed border-offline',
}

const matches = (trip: TripRow, filter: Filter) =>
    filter === 'all' || (trip.status === 'active') === (filter === 'ongoing')

export function TripList({
    trips,
    live,
    now,
    onSelect,
}: {
    trips: TripRow[] | null
    live: ActiveTrip[] // positions of the ongoing trips
    now: number
    onSelect: (tripId: string) => void
}) {
    const [filter, setFilter] = useState<Filter>('ongoing')
    const [search, setSearch] = useState('')

    const wanted = search.trim().toLowerCase()
    const found = trips?.filter((t) =>
        [t.plate_number, t.driver_name, t.route_name, t.origin_name, t.destination_name]
            .join(' ')
            .toLowerCase()
            .includes(wanted)
    )
    const visible = found?.filter((t) => matches(t, filter))
    const count = (f: Filter) => found?.filter((t) => matches(t, f)).length

    return (
        <>
            <div className="border-outline-variant space-y-3 border-b px-5 py-3">
                <SearchField
                    label="Search plate, driver or route"
                    value={search}
                    onChange={setSearch}
                />
                <Segmented
                    label="Which trips"
                    value={filter}
                    onChange={setFilter}
                    options={[
                        { value: 'ongoing', label: 'Ongoing', count: count('ongoing') },
                        { value: 'ended', label: 'Ended', count: count('ended') },
                        { value: 'all', label: 'All', count: count('all') },
                    ]}
                />
            </div>

            {!visible ? (
                <LoadingRows rows={4} />
            ) : visible.length === 0 ? (
                <EmptyState
                    icon={Radio}
                    title={
                        wanted
                            ? 'No trip matches'
                            : filter === 'ongoing'
                              ? 'No ongoing trips'
                              : 'No trips yet'
                    }
                >
                    A trip appears here when a driver starts one on the TapTrace unit.
                </EmptyState>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {visible.map((trip) => {
                        const ongoing = trip.status === 'active'
                        const position = live.find((t) => t.trip_id === trip.trip_id)
                        const lastAt = position?.last_location_at ?? null
                        const freshness = freshnessOf(lastAt, now)
                        return (
                            <li key={trip.trip_id}>
                                <button
                                    type="button"
                                    onClick={() => onSelect(trip.trip_id)}
                                    className="hover:bg-surface-low block w-full px-5 py-3.5 text-left focus-visible:-outline-offset-2"
                                >
                                    <span className="flex items-center justify-between gap-2">
                                        <span className="flex min-w-0 items-center gap-2">
                                            {ongoing && (
                                                <span
                                                    className={cn(
                                                        'h-2.5 w-2.5 shrink-0 rounded-full',
                                                        DOT[freshness]
                                                    )}
                                                    aria-hidden="true"
                                                />
                                            )}
                                            <span className="truncate font-mono font-medium">
                                                {trip.plate_number}
                                            </span>
                                            {trip.is_simulated && <SimTag />}
                                        </span>
                                        <span className="text-on-surface-variant shrink-0 text-xs">
                                            {!ongoing
                                                ? formatDateTime(trip.start_time)
                                                : lastAt
                                                  ? `${FRESHNESS_LABEL[freshness]} · ${timeAgo(lastAt, now)}`
                                                  : 'No position yet'}
                                        </span>
                                    </span>
                                    <span className="mt-0.5 block truncate text-[13px]">
                                        {trip.origin_name
                                            ? `${trip.origin_name} → ${trip.destination_name}`
                                            : 'No route set'}
                                    </span>
                                    <span className="text-on-surface-variant block truncate text-xs">
                                        {trip.driver_name} ·{' '}
                                        {ongoing
                                            ? formatDuration(trip.start_time, now)
                                            : trip.end_time
                                              ? formatElapsed(trip.start_time, trip.end_time)
                                              : '—'}
                                    </span>
                                    <span className="mt-2 flex items-center justify-between gap-3">
                                        {ongoing ? (
                                            <Occupancy
                                                count={
                                                    position?.passenger_count ??
                                                    trip.passenger_count
                                                }
                                                capacity={trip.capacity}
                                            />
                                        ) : (
                                            <span className="text-xs">
                                                <span className="font-mono">
                                                    {trip.total_boardings}
                                                </span>{' '}
                                                {trip.total_boardings === 1
                                                    ? 'boarding'
                                                    : 'boardings'}
                                            </span>
                                        )}
                                        {trip.unresolved_complaints > 0 && (
                                            <span className="text-error flex items-center gap-1 text-xs font-medium">
                                                <MessageSquare
                                                    className="h-3.5 w-3.5"
                                                    aria-hidden="true"
                                                />
                                                {trip.unresolved_complaints} unresolved
                                            </span>
                                        )}
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            )}
        </>
    )
}
