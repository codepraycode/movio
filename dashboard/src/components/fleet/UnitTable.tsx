import { Fragment, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import type { TapTraceDevice, Vehicle } from '../../lib/api'
import { Button } from '../ui/Button'
import { StatusChip } from '../ui/StatusChip'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { LastSeen } from './LastSeen'
import { HealthDetails, OnlineChip } from './UnitHealth'
import { UnitChecks } from './UnitChecks'
import { HARDWARE_FIELDS, HARDWARE_LABELS } from './hardware'

// Registered units: each row is a unit, and through it a vehicle and its driver.
export function UnitTable({
    units,
    vehicles,
    busyId,
    onManage,
    onEditVehicle,
    onRemove,
    onAccept,
}: {
    units: TapTraceDevice[]
    vehicles: Vehicle[]
    busyId: string | null
    onManage: (device: TapTraceDevice) => void
    onEditVehicle: (vehicle: Vehicle) => void
    onRemove: (device: TapTraceDevice) => void
    onAccept: (device: TapTraceDevice) => void
}) {
    // The unit whose remote checks are open (one at a time).
    const [checking, setChecking] = useState<string | null>(null)
    return (
        <table className="data-table">
            <thead>
                <tr>
                    <th>TapTrace unit</th>
                    <th>Vehicle</th>
                    <th>Driver</th>
                    <th>Usual route</th>
                    <th>Last seen</th>
                    <th>
                        <span className="sr-only">Actions</span>
                    </th>
                </tr>
            </thead>
            <tbody>
                {units.map((d) => {
                    const vehicle = vehicles.find((v) => v.vehicle_id === d.vehicle_id)
                    return (
                        <Fragment key={d.device_id}>
                            <tr>
                                <td className="whitespace-nowrap">
                                    <span className="font-mono font-medium">{d.device_code}</span>
                                    {d.sim_number && (
                                        <span className="text-on-surface-variant block font-mono text-xs">
                                            {d.sim_number}
                                        </span>
                                    )}
                                    <span className="mt-1 flex flex-wrap gap-1">
                                        <OnlineChip
                                            online={d.online}
                                            reportsHealth={!!d.health_at}
                                        />
                                        {d.ready && (
                                            <StatusChip tone="positive">Ready for trips</StatusChip>
                                        )}
                                    </span>
                                </td>
                                <td className="whitespace-nowrap">
                                    {vehicle ? (
                                        <button
                                            type="button"
                                            title="Edit this vehicle"
                                            onClick={() => onEditVehicle(vehicle)}
                                            className="hover:text-primary rounded text-left hover:underline"
                                        >
                                            <span className="font-mono">
                                                {vehicle.plate_number}
                                            </span>
                                            <VehicleNote vehicle={vehicle} />
                                        </button>
                                    ) : (
                                        <StatusChip tone="warning">Needs a vehicle</StatusChip>
                                    )}
                                </td>
                                <td>
                                    {!vehicle || !vehicle.is_active ? (
                                        <Dash />
                                    ) : vehicle.assigned_driver_id ? (
                                        vehicle.driver_name
                                    ) : (
                                        <StatusChip tone="warning" icon={AlertTriangle}>
                                            Needs a driver
                                        </StatusChip>
                                    )}
                                </td>
                                <td>{vehicle?.default_route_name ?? <Dash />}</td>
                                <td className="whitespace-nowrap">
                                    <LastSeen at={d.last_seen} />
                                </td>
                                <td className="text-right whitespace-nowrap">
                                    <Button
                                        size="sm"
                                        variant="text"
                                        aria-expanded={checking === d.device_id}
                                        onClick={() =>
                                            setChecking(
                                                checking === d.device_id ? null : d.device_id
                                            )
                                        }
                                    >
                                        {checking === d.device_id ? 'Hide checks' : 'Checks'}
                                    </Button>
                                    <Button size="sm" variant="tonal" onClick={() => onManage(d)}>
                                        Manage
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="dangerText"
                                        disabled={busyId === d.device_id}
                                        onClick={() => onRemove(d)}
                                    >
                                        Remove
                                    </Button>
                                </td>
                            </tr>

                            <tr>
                                <td colSpan={6} className="!pt-0">
                                    <HealthDetails
                                        health={d.health}
                                        healthAt={d.health_at}
                                        online={d.online}
                                        lastSeen={d.last_seen}
                                    />
                                </td>
                            </tr>

                            {checking === d.device_id && (
                                <tr>
                                    <td colSpan={6}>
                                        <UnitChecks device={d} />
                                    </td>
                                </tr>
                            )}

                            {d.pending_hardware && (
                                <tr>
                                    <td colSpan={6}>
                                        <HardwareWarning
                                            device={d}
                                            busy={busyId === d.device_id}
                                            onAccept={() => onAccept(d)}
                                        />
                                    </td>
                                </tr>
                            )}
                        </Fragment>
                    )
                })}
            </tbody>
        </table>
    )
}

function VehicleNote({ vehicle }: { vehicle: Vehicle }) {
    return (
        <span className="text-on-surface-variant block text-xs">
            {VEHICLE_TYPE_LABEL[vehicle.vehicle_type]}
            {' · '}
            {vehicle.capacity} seats
            {!vehicle.is_active && ' · deactivated'}
        </span>
    )
}

const Dash = () => <span className="text-on-surface-variant">—</span>

function HardwareWarning({
    device,
    busy,
    onAccept,
}: {
    device: TapTraceDevice
    busy: boolean
    onAccept: () => void
}) {
    return (
        <div className="bg-warning-container text-on-warning-container flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3">
            <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                    <p className="font-medium">{device.device_code} reports different hardware</p>
                    {HARDWARE_FIELDS.filter((f) => device.pending_hardware?.[f]).map((f) => (
                        <p key={f} className="text-xs">
                            {HARDWARE_LABELS[f]}: saved{' '}
                            <span className="font-mono">{device[f]}</span>, now{' '}
                            <span className="font-mono">{device.pending_hardware?.[f]}</span>
                        </p>
                    ))}
                </div>
            </div>
            <Button
                size="sm"
                variant="outlined"
                className="bg-surface-lowest"
                disabled={busy}
                onClick={onAccept}
            >
                Accept new hardware
            </Button>
        </div>
    )
}
