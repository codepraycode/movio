import { Cpu, WifiOff } from 'lucide-react'
import type { ActiveTrip, FleetUnit } from '../../lib/api'
import { Segmented } from '../ui/Segmented'
import { SearchField } from '../ui/Field'
import { StatusChip } from '../ui/StatusChip'
import { EmptyState, LoadingRows } from '../ui/States'
import { FRESHNESS_LABEL, freshnessOf } from '../../lib/freshness'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { timeAgo } from '../../lib/format'
import { useState } from 'react'

type Filter = 'all' | 'on_trip' | 'ready'

// Everything MovIO can run today: each TapTrace unit that is on a trip or ready for
// one. The unit comes first; the vehicle and driver are what is attached to it.
// A unit that still needs a vehicle or a driver is not here: Fleet says what it lacks.
// Ready units have no position to draw until their first trip, so only units on a
// trip appear on the map; this list shows both.
export function FleetList({
    units,
    live,
    now,
    onSelectTrip,
}: {
    units: FleetUnit[] | null
    live: ActiveTrip[] // freshest positions of the ongoing trips
    now: number
    onSelectTrip: (tripId: string) => void
}) {
    const [filter, setFilter] = useState<Filter>('all')
    const [search, setSearch] = useState('')

    const wanted = search.trim().toLowerCase()
    const found = units?.filter((u) =>
        [u.device_code, u.vehicle.plate_number, u.driver.name]
            .join(' ')
            .toLowerCase()
            .includes(wanted)
    )
    const visible = found?.filter((u) => filter === 'all' || u.state === filter)
    const count = (f: Filter) => found?.filter((u) => f === 'all' || u.state === f).length

    return (
        <>
            <div className="border-outline-variant space-y-3 border-b px-5 py-3">
                <SearchField
                    label="Search unit, plate or driver"
                    value={search}
                    onChange={setSearch}
                />
                <Segmented
                    label="Which units"
                    value={filter}
                    onChange={setFilter}
                    options={[
                        { value: 'all', label: 'All', count: count('all') },
                        { value: 'on_trip', label: 'On trip', count: count('on_trip') },
                        { value: 'ready', label: 'Ready', count: count('ready') },
                    ]}
                />
            </div>

            {!visible ? (
                <LoadingRows rows={4} />
            ) : visible.length === 0 ? (
                <EmptyState icon={Cpu} title={wanted ? 'No unit matches' : 'No units ready'}>
                    A TapTrace unit is listed once it is registered on an active vehicle that has a
                    driver. Set that up in Fleet.
                </EmptyState>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {visible.map((unit) => {
                        const onTrip = unit.state === 'on_trip'
                        // The socket keeps the trip's position newer than this list.
                        const position = live.find((t) => t.trip_id === unit.trip_id)
                        const lastAt =
                            position?.last_location_at ?? unit.last_position?.recorded_at ?? null
                        const row = (
                            <>
                                <span className="flex items-center justify-between gap-2">
                                    <span className="truncate font-mono font-medium">
                                        {unit.device_code}
                                    </span>
                                    <span className="flex shrink-0 items-center gap-1">
                                        {/* Only a unit that sends health reports can be called offline. */}
                                        {unit.health_at && !unit.online && (
                                            <StatusChip tone="warning" icon={WifiOff}>
                                                Offline
                                            </StatusChip>
                                        )}
                                        {onTrip ? (
                                            <StatusChip tone="positive">On trip</StatusChip>
                                        ) : (
                                            <StatusChip tone="neutral">Ready</StatusChip>
                                        )}
                                    </span>
                                </span>
                                <span className="mt-0.5 block truncate text-[13px]">
                                    <span className="font-mono">{unit.vehicle.plate_number}</span>
                                    {' · '}
                                    {VEHICLE_TYPE_LABEL[unit.vehicle.vehicle_type]}
                                </span>
                                <span className="text-on-surface-variant block truncate text-xs">
                                    {unit.driver.name}
                                    {onTrip &&
                                        (lastAt
                                            ? ` · ${FRESHNESS_LABEL[freshnessOf(lastAt, now)]}, ${timeAgo(lastAt, now)}`
                                            : ' · no position yet')}
                                    {!onTrip &&
                                        unit.last_seen &&
                                        ` · unit seen ${timeAgo(unit.last_seen, now)}`}
                                </span>
                            </>
                        )
                        return (
                            <li key={unit.device_id}>
                                {unit.trip_id ? (
                                    <button
                                        type="button"
                                        title="Open this trip"
                                        onClick={() => onSelectTrip(unit.trip_id!)}
                                        className="hover:bg-surface-low block w-full px-5 py-3.5 text-left focus-visible:-outline-offset-2"
                                    >
                                        {row}
                                    </button>
                                ) : (
                                    <div className="px-5 py-3.5">{row}</div>
                                )}
                            </li>
                        )
                    })}
                </ul>
            )}
        </>
    )
}
