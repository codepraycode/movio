import { useState, type ReactNode } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ChevronRight, Cpu, MapPinOff } from 'lucide-react'
import type { FleetUnit, TapTraceDevice, Vehicle } from '../../lib/api'
import { useIsSmUp } from '../../hooks/useMediaQuery'
import { cn } from '../../lib/cn'
import { Card } from '../ui/Page'
import { Segmented } from '../ui/Segmented'
import { EmptyState } from '../ui/States'
import { StatTile } from '../ui/StatTile'
import { StatusChip } from '../ui/StatusChip'
import { SignalBars } from '../unit/SignalBars'
import { offCampusBy } from '../unit/unit-position'
import { LastSeen } from './LastSeen'
import { unitPath } from './unit-path'
import { formatDbm } from './health-format'
import { OnlineChip, RegistrationChip, TripReadinessChip } from './unit-state'

type Filter = 'all' | TapTraceDevice['status']

// Waiting units first (they need an admin), then registered, then removed; by code inside each.
const ORDER: Record<TapTraceDevice['status'], number> = { pending: 0, registered: 1, removed: 2 }

// Fleet > TapTrace units: every unit that has ever reached MovIO, whatever its state.
// A row opens the unit's own screen (its live state, cards, checks and details).
export function UnitsTab({
    devices,
    vehicles,
    fleet,
}: {
    devices: TapTraceDevice[]
    vehicles: Vehicle[]
    fleet: FleetUnit[]
}) {
    const wide = useIsSmUp()
    const navigate = useNavigate()
    const [filter, setFilter] = useState<Filter>('all')

    const count = (status: TapTraceDevice['status']) =>
        devices.filter((d) => d.status === status).length
    const shown = devices
        .filter((d) => filter === 'all' || d.status === filter)
        .sort(
            (a, b) =>
                ORDER[a.status] - ORDER[b.status] || a.device_code.localeCompare(b.device_code)
        )
    const registered = devices.filter((d) => d.status === 'registered')

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Units registered" value={registered.length} />
                <StatTile
                    label="Online now"
                    value={registered.filter((d) => d.online).length}
                    note="heard from in the last 3 min"
                />
                <StatTile
                    label="Ready or on a trip"
                    value={registered.filter((d) => d.ready).length}
                    note={`${fleet.filter((f) => f.state === 'on_trip').length} on a trip`}
                />
                <StatTile label="Waiting for setup" value={count('pending')} />
            </div>

            <Card className="min-w-0">
                <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
                    <div>
                        <h2 className="text-base font-semibold">TapTrace units</h2>
                        <p className="text-on-surface-variant mt-0.5 text-xs leading-relaxed">
                            A unit appears here the first time it reaches MovIO. It works once it is
                            registered. Open a unit for its live state, cards and checks.
                        </p>
                    </div>
                    <Segmented
                        label="Show units"
                        value={filter}
                        onChange={setFilter}
                        options={[
                            { value: 'all', label: 'All', count: devices.length },
                            {
                                value: 'registered',
                                label: 'Registered',
                                count: count('registered'),
                            },
                            { value: 'pending', label: 'Waiting', count: count('pending') },
                            { value: 'removed', label: 'Removed', count: count('removed') },
                        ]}
                    />
                </div>

                {shown.length === 0 ? (
                    <EmptyState icon={Cpu} title={devices.length ? 'No unit here' : 'No unit yet'}>
                        {devices.length
                            ? 'No unit is in this state.'
                            : 'Give a unit its code and flespi token, then switch it on.'}
                    </EmptyState>
                ) : !wide ? (
                    <ul className="divide-outline-variant border-outline-variant divide-y border-t">
                        {shown.map((d) => {
                            const vehicle = vehicles.find((v) => v.vehicle_id === d.vehicle_id)
                            const unitFleet = fleet.find((f) => f.device_id === d.device_id)
                            return (
                                <li key={d.device_id}>
                                    <Link
                                        to={unitPath(d)}
                                        className={cn(
                                            'active:bg-surface-low flex w-full items-start gap-3 px-4 py-3.5 focus-visible:-outline-offset-2',
                                            d.status === 'removed' && 'text-on-surface-variant'
                                        )}
                                    >
                                        <span className="min-w-0 flex-1">
                                            <span className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                                <span className="font-mono font-medium">
                                                    {d.device_code}
                                                </span>
                                                <RegistrationChip status={d.status} />
                                            </span>
                                            <span className="mt-2 block">
                                                <StateChips device={d} fleet={unitFleet} />
                                            </span>
                                            <span className="text-on-surface-variant mt-2 flex flex-wrap items-center gap-x-3 gap-y-0.5 text-xs">
                                                <SignalCell device={d} />
                                                <span>
                                                    <VehicleCell vehicle={vehicle} inline />
                                                </span>
                                                <span>
                                                    <LastSeen at={d.last_seen} />
                                                </span>
                                                {d.firmware_version && (
                                                    <span>fw {d.firmware_version}</span>
                                                )}
                                            </span>
                                        </span>
                                        <ChevronRight
                                            className="text-on-surface-variant mt-1 h-5 w-5 shrink-0"
                                            aria-hidden="true"
                                        />
                                    </Link>
                                </li>
                            )
                        })}
                    </ul>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Unit</th>
                                    <th>State</th>
                                    <th>Signal</th>
                                    <th>Vehicle</th>
                                    <th>Last active</th>
                                    <th>Firmware</th>
                                    <th>
                                        <span className="sr-only">Open</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {shown.map((d) => {
                                    const vehicle = vehicles.find(
                                        (v) => v.vehicle_id === d.vehicle_id
                                    )
                                    const unitFleet = fleet.find((f) => f.device_id === d.device_id)
                                    return (
                                        <tr
                                            key={d.device_id}
                                            className={cn(
                                                'hover:bg-surface-low cursor-pointer',
                                                d.status === 'removed' && 'text-on-surface-variant'
                                            )}
                                            onClick={() => navigate(unitPath(d))}
                                        >
                                            <td className="whitespace-nowrap">
                                                {/* The link is the keyboard way in; the row click is for the mouse. */}
                                                <Link
                                                    to={unitPath(d)}
                                                    onClick={(e) => e.stopPropagation()}
                                                    className="font-mono font-medium hover:underline"
                                                >
                                                    {d.device_code}
                                                </Link>
                                                <span className="mt-1 block">
                                                    <RegistrationChip status={d.status} />
                                                </span>
                                            </td>
                                            <td>
                                                <StateChips device={d} fleet={unitFleet} />
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <SignalCell device={d} />
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <VehicleCell vehicle={vehicle} />
                                            </td>
                                            <td className="whitespace-nowrap">
                                                <LastSeen at={d.last_seen} />
                                            </td>
                                            <td className="whitespace-nowrap">
                                                {d.firmware_version ?? (
                                                    <span className="text-on-surface-variant">
                                                        —
                                                    </span>
                                                )}
                                            </td>
                                            <td className="text-right">
                                                <ChevronRight
                                                    className="text-on-surface-variant inline h-4 w-4"
                                                    aria-hidden="true"
                                                />
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </>
    )
}

// Online / readiness / hardware chips of a unit, in the table's State column and on a phone's card.
function StateChips({ device, fleet }: { device: TapTraceDevice; fleet: FleetUnit | undefined }) {
    return (
        <span className="flex flex-wrap gap-1">
            {device.status !== 'removed' && (
                <OnlineChip online={device.online} reportsHealth={!!device.health_at} />
            )}
            <TripReadinessChip device={device} fleet={fleet} />
            {offCampusBy(fleet) !== null && (
                <StatusChip tone="warning" icon={MapPinOff}>
                    Off campus
                </StatusChip>
            )}
            {device.pending_hardware && device.status === 'registered' && (
                <StatusChip tone="warning">Hardware changed</StatusChip>
            )}
        </span>
    )
}

// The signal of a registered unit from its latest health report: bars and dBm. A unit that is
// offline shows nothing (its last report is old), and one without health shows a dash.
function SignalCell({ device }: { device: TapTraceDevice }) {
    const csq = device.health?.csq
    if (device.status !== 'registered' || csq === undefined || !device.online)
        return <span className="text-on-surface-variant">—</span>
    return (
        <span className="text-on-surface inline-flex items-center gap-2">
            <SignalBars csq={csq} />
            <span className="text-xs">{formatDbm(csq)}</span>
        </span>
    )
}

// The vehicle a unit is fitted to and its driver: two lines in the table, one on a phone.
function VehicleCell({
    vehicle,
    inline,
}: {
    vehicle: Vehicle | undefined
    inline?: boolean
}): ReactNode {
    if (!vehicle)
        return <span className="text-on-surface-variant">{inline ? 'No vehicle' : '—'}</span>
    return (
        <>
            <span className={cn('font-mono', inline && 'text-on-surface')}>
                {vehicle.plate_number}
            </span>
            {inline ? (
                <> · {vehicle.driver_name ?? 'No driver'}</>
            ) : (
                <span className="text-on-surface-variant block text-xs">
                    {vehicle.driver_name ?? 'No driver'}
                </span>
            )}
        </>
    )
}
