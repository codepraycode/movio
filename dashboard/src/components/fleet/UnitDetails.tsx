import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import type { FleetUnit, TapTraceDevice, Vehicle } from '../../lib/api'
import { formatDateTime, timeAgo } from '../../lib/format'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { Button } from '../ui/Button'
import { UnitCardReader } from '../cards/UnitCardReader'
import { Fact } from './Fact'
import { HardwareWarning } from './HardwareWarning'
import { UnitChecks } from './UnitChecks'
import { HealthDetails } from './UnitHealth'
import { HARDWARE_FIELDS, HARDWARE_LABELS } from './hardware'

export interface UnitActions {
    busyId: string | null
    onManage: (device: TapTraceDevice) => void // opens the set-up / manage form
    onEditVehicle: (vehicle: Vehicle) => void
    onRemove: (device: TapTraceDevice) => void
    onAccept: (device: TapTraceDevice) => void
}

// A date and how long ago, e.g. "3 Dec 2026, 14:05 (2 min ago)".
function When({ at, never = 'Never' }: { at: string | null; never?: string }) {
    if (!at) return <span className="text-on-surface-variant">{never}</span>
    return (
        <>
            {formatDateTime(at)} <span className="text-on-surface-variant">({timeAgo(at)})</span>
        </>
    )
}

const Mono = ({ children }: { children: ReactNode }) => (
    <span className="font-mono text-[13px] break-all">{children}</span>
)

const None = ({ children = '—' }: { children?: ReactNode }) => (
    <span className="text-on-surface-variant">{children}</span>
)

function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <section className="min-w-0">
            <h3 className="text-on-surface-variant mb-2 text-[11px] font-semibold tracking-wider uppercase">
                {title}
            </h3>
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2">{children}</dl>
        </section>
    )
}

// Everything MovIO knows about one unit, opened under its row on Fleet > TapTrace units.
export function UnitDetails({
    device,
    vehicle,
    fleet,
    actions,
}: {
    device: TapTraceDevice
    vehicle: Vehicle | undefined
    fleet: FleetUnit | undefined
    actions: UnitActions
}) {
    const [checking, setChecking] = useState(false)
    const registered = device.status === 'registered'
    const busy = actions.busyId === device.device_id

    return (
        <div className="bg-surface-low space-y-5 rounded-xl p-4">
            {device.pending_hardware && registered && (
                <HardwareWarning
                    device={device}
                    busy={busy}
                    onAccept={() => actions.onAccept(device)}
                />
            )}

            <div className="grid gap-6 md:grid-cols-2 xl:grid-cols-3">
                <Group title="Identity">
                    <Fact label="Unit code">
                        <Mono>{device.device_code}</Mono>
                    </Fact>
                    <Fact label="SIM number">
                        {device.sim_number ? <Mono>{device.sim_number}</Mono> : <None />}
                    </Fact>
                    <Fact label="First reached MovIO">
                        <When at={device.first_seen_at} />
                    </Fact>
                    <Fact label="Registered">
                        <When at={device.registered_at} />
                    </Fact>
                    <Fact label="Last active">
                        <When at={device.last_seen} never="Never heard from" />
                    </Fact>
                    <Fact label="System ID">
                        <Mono>{device.device_id}</Mono>
                    </Fact>
                </Group>

                <Group title="Hardware">
                    {HARDWARE_FIELDS.map((f) => (
                        <Fact key={f} label={HARDWARE_LABELS[f]}>
                            {device[f] ? <Mono>{device[f]}</Mono> : <None>Not reported</None>}
                        </Fact>
                    ))}
                    <Fact label="Firmware">
                        {device.firmware_version ?? <None>Not reported</None>}
                    </Fact>
                </Group>

                <Group title="Vehicle and trips">
                    <Fact label="Vehicle">
                        {vehicle ? (
                            <button
                                type="button"
                                title="Edit this vehicle"
                                onClick={() => actions.onEditVehicle(vehicle)}
                                className="hover:text-primary rounded text-left hover:underline"
                            >
                                <Mono>{vehicle.plate_number}</Mono>
                                <span className="text-on-surface-variant block text-xs">
                                    {VEHICLE_TYPE_LABEL[vehicle.vehicle_type]} · {vehicle.capacity}{' '}
                                    seats
                                    {!vehicle.is_active && ' · deactivated'}
                                </span>
                            </button>
                        ) : (
                            <None>None</None>
                        )}
                    </Fact>
                    <Fact label="Driver">{vehicle?.driver_name ?? <None>None</None>}</Fact>
                    <Fact label="Usual route">
                        {vehicle?.default_route_name ?? <None>None</None>}
                    </Fact>
                    <Fact label="Trip now">
                        {fleet?.state === 'on_trip' && fleet.trip_id ? (
                            <Link
                                to={`/?view=trips&trip=${fleet.trip_id}`}
                                className="text-primary underline"
                            >
                                Running: open in Control Room
                            </Link>
                        ) : (
                            <None>None</None>
                        )}
                    </Fact>
                    {fleet?.last_position && (
                        <Fact label="Last position">
                            <Mono>
                                {fleet.last_position.latitude.toFixed(5)},{' '}
                                {fleet.last_position.longitude.toFixed(5)}
                            </Mono>
                            <span className="text-on-surface-variant block text-xs">
                                {timeAgo(fleet.last_position.recorded_at)}
                            </span>
                        </Fact>
                    )}
                </Group>
            </div>

            {registered && (
                <div>
                    <h3 className="text-on-surface-variant mb-2 text-[11px] font-semibold tracking-wider uppercase">
                        Health
                    </h3>
                    <HealthDetails
                        health={device.health}
                        healthAt={device.health_at}
                        online={device.online}
                        lastSeen={device.last_seen}
                    />
                </div>
            )}

            {registered && (
                <UnitCardReader device={device} tripRunning={fleet?.state === 'on_trip'} />
            )}

            {device.status === 'pending' && (
                <p className="text-on-surface-variant text-xs">
                    This unit reached MovIO but isn&apos;t allowed to work yet. Set it up to
                    register it, or remove it if you don&apos;t know it.
                </p>
            )}
            {device.status === 'removed' && (
                <p className="text-on-surface-variant text-xs">
                    Removed: its records are ignored. Its trip history is kept. To stop it
                    connecting at all, delete its token in flespi.
                </p>
            )}

            <div className="flex flex-wrap justify-end gap-2">
                {registered && (
                    <Button
                        size="sm"
                        variant="text"
                        aria-expanded={checking}
                        onClick={() => setChecking(!checking)}
                    >
                        {checking ? 'Hide checks' : 'Checks'}
                    </Button>
                )}
                {device.status !== 'removed' && (
                    <Button
                        size="sm"
                        variant="dangerText"
                        disabled={busy}
                        onClick={() => actions.onRemove(device)}
                    >
                        Remove
                    </Button>
                )}
                <Button
                    size="sm"
                    variant={registered ? 'tonal' : 'filled'}
                    onClick={() => actions.onManage(device)}
                >
                    {registered
                        ? 'Manage'
                        : device.status === 'pending'
                          ? 'Set up'
                          : 'Register again'}
                </Button>
            </div>

            {checking && registered && <UnitChecks device={device} />}
        </div>
    )
}
