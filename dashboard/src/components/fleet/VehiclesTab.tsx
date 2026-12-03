import { useState } from 'react'
import { AlertTriangle, CheckCircle2, CircleSlash } from 'lucide-react'
import type { FleetUnit, TapTraceDevice, Vehicle } from '../../lib/api'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { Button } from '../ui/Button'
import { DataTable } from '../ui/DataTable'
import { Section } from '../ui/Section'
import { Segmented } from '../ui/Segmented'
import { StatTile } from '../ui/StatTile'
import { StatusChip } from '../ui/StatusChip'

type Filter = 'all' | 'active' | 'no_unit' | 'inactive'

const Dash = () => <span className="text-on-surface-variant">—</span>

// Fleet > Vehicles: every vehicle, the TapTrace unit fitted to it and who drives it.
export function VehiclesTab({
    vehicles,
    devices,
    fleet,
    busyId,
    onEdit,
    onToggleActive,
}: {
    vehicles: Vehicle[]
    devices: TapTraceDevice[]
    fleet: FleetUnit[]
    busyId: string | null
    onEdit: (vehicle: Vehicle) => void
    onToggleActive: (vehicle: Vehicle) => void
}) {
    const [filter, setFilter] = useState<Filter>('all')
    // Only a registered unit counts as fitted (one per vehicle, enforced by the database).
    const unitOf = (v: Vehicle) =>
        devices.find((d) => d.status === 'registered' && d.vehicle_id === v.vehicle_id)
    const onTrip = (v: Vehicle) =>
        fleet.some((f) => f.state === 'on_trip' && f.vehicle.vehicle_id === v.vehicle_id)

    const active = vehicles.filter((v) => v.is_active)
    const noUnit = vehicles.filter((v) => !unitOf(v))
    const inactive = vehicles.filter((v) => !v.is_active)
    const shown =
        filter === 'active'
            ? active
            : filter === 'no_unit'
              ? noUnit
              : filter === 'inactive'
                ? inactive
                : vehicles

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Vehicles in service" value={active.length} />
                <StatTile
                    label="With a TapTrace unit"
                    value={active.filter((v) => unitOf(v)).length}
                    note="in service"
                />
                <StatTile
                    label="Without a driver"
                    value={active.filter((v) => !v.assigned_driver_id).length}
                    note="in service"
                />
                <StatTile label="On a trip now" value={vehicles.filter(onTrip).length} />
            </div>

            <Section
                title="Vehicles"
                description="A vehicle without a unit can't be tracked or take taps."
                action={
                    <Segmented
                        label="Show vehicles"
                        value={filter}
                        onChange={setFilter}
                        options={[
                            { value: 'all', label: 'All', count: vehicles.length },
                            { value: 'active', label: 'In service', count: active.length },
                            { value: 'no_unit', label: 'No unit', count: noUnit.length },
                            { value: 'inactive', label: 'Deactivated', count: inactive.length },
                        ]}
                    />
                }
                flush
            >
                <DataTable
                    rows={shown}
                    rowKey={(v) => v.vehicle_id}
                    empty={vehicles.length ? 'No vehicle here.' : 'No vehicle yet. Add one.'}
                    columns={[
                        {
                            header: 'Plate',
                            cell: (v) => <span className="font-mono">{v.plate_number}</span>,
                        },
                        {
                            header: 'Type',
                            cell: (v) =>
                                `${VEHICLE_TYPE_LABEL[v.vehicle_type]} · ${v.capacity} seats`,
                        },
                        {
                            header: 'TapTrace unit',
                            cell: (v) => {
                                const unit = unitOf(v)
                                return unit ? (
                                    <span className="font-mono">{unit.device_code}</span>
                                ) : (
                                    <StatusChip tone="warning" icon={AlertTriangle}>
                                        No unit
                                    </StatusChip>
                                )
                            },
                        },
                        {
                            header: 'Driver',
                            cell: (v) =>
                                v.driver_name ??
                                (v.is_active ? (
                                    <StatusChip tone="warning">Needs a driver</StatusChip>
                                ) : (
                                    <Dash />
                                )),
                        },
                        { header: 'Usual route', cell: (v) => v.default_route_name ?? <Dash /> },
                        {
                            header: 'Status',
                            cell: (v) =>
                                onTrip(v) ? (
                                    <StatusChip tone="positive">On a trip</StatusChip>
                                ) : (
                                    <StatusChip
                                        tone={v.is_active ? 'positive' : 'neutral'}
                                        icon={v.is_active ? CheckCircle2 : CircleSlash}
                                    >
                                        {v.is_active ? 'In service' : 'Deactivated'}
                                    </StatusChip>
                                ),
                        },
                        {
                            header: ' ',
                            cell: (v) => (
                                <span className="flex justify-end">
                                    <Button size="sm" variant="text" onClick={() => onEdit(v)}>
                                        Edit
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={v.is_active ? 'dangerText' : 'text'}
                                        disabled={busyId === v.vehicle_id}
                                        onClick={() => onToggleActive(v)}
                                    >
                                        {v.is_active ? 'Deactivate' : 'Reactivate'}
                                    </Button>
                                </span>
                            ),
                        },
                    ]}
                />
            </Section>
        </>
    )
}
