import { Link } from 'react-router-dom'
import type { FleetUnit, TapTraceDevice, UserSummary, Vehicle } from '../../lib/api'
import { Banner } from '../ui/Banner'
import { DataTable } from '../ui/DataTable'
import { Section } from '../ui/Section'
import { StatTile } from '../ui/StatTile'
import { StatusChip } from '../ui/StatusChip'

const Dash = () => <span className="text-on-surface-variant">—</span>

// Fleet > Drivers: accounts with the driver role, the vehicle each drives and that
// vehicle's unit. A driver is given a vehicle from the vehicle's form (click the plate).
export function DriversTab({
    drivers,
    vehicles,
    devices,
    fleet,
    onEditVehicle,
}: {
    drivers: UserSummary[]
    vehicles: Vehicle[]
    devices: TapTraceDevice[]
    fleet: FleetUnit[]
    onEditVehicle: (vehicle: Vehicle) => void
}) {
    const vehiclesOf = (d: UserSummary) =>
        vehicles.filter((v) => v.assigned_driver_id === d.user_id)
    const unitOf = (v: Vehicle) =>
        devices.find((u) => u.status === 'registered' && u.vehicle_id === v.vehicle_id)
    // The driver on a trip is the trip's driver, which can differ from the assigned one.
    const onTrip = (d: UserSummary) =>
        fleet.some((f) => f.state === 'on_trip' && f.driver.user_id === d.user_id)

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile label="Drivers" value={drivers.length} />
                <StatTile
                    label="With a vehicle"
                    value={drivers.filter((d) => vehiclesOf(d).length > 0).length}
                />
                <StatTile label="On a trip now" value={drivers.filter(onTrip).length} />
            </div>

            {drivers.length === 0 && (
                <Banner tone="info">
                    No account is a driver yet.{' '}
                    <Link to="/settings?tab=access" className="font-semibold underline">
                        Give someone the driver role in Settings
                    </Link>
                    .
                </Banner>
            )}

            <Section
                title="Drivers"
                description={
                    <>
                        Accounts with the driver role, set in{' '}
                        <Link to="/settings?tab=access" className="text-primary underline">
                            Settings
                        </Link>
                        . To give a driver a vehicle, edit the vehicle.
                    </>
                }
                flush
            >
                <DataTable
                    rows={drivers}
                    rowKey={(d) => d.user_id}
                    empty="No drivers yet."
                    columns={[
                        {
                            header: 'Name',
                            cell: (d) => (
                                <>
                                    {d.full_name ?? `@${d.username}`}
                                    {d.full_name && (
                                        <span className="text-on-surface-variant block text-xs">
                                            @{d.username}
                                        </span>
                                    )}
                                </>
                            ),
                        },
                        { header: 'Email', cell: (d) => d.email },
                        {
                            header: 'Vehicle',
                            cell: (d) => {
                                const list = vehiclesOf(d)
                                if (list.length === 0)
                                    return (
                                        <span className="text-on-surface-variant">No vehicle</span>
                                    )
                                return (
                                    <span className="flex flex-col items-start">
                                        {list.map((v) => (
                                            <button
                                                key={v.vehicle_id}
                                                type="button"
                                                title="Edit this vehicle"
                                                onClick={() => onEditVehicle(v)}
                                                className="hover:text-primary inline-flex min-h-10 items-center rounded font-mono hover:underline lg:min-h-0"
                                            >
                                                {v.plate_number}
                                                {!v.is_active && ' (deactivated)'}
                                            </button>
                                        ))}
                                    </span>
                                )
                            },
                        },
                        {
                            header: 'TapTrace unit',
                            cell: (d) => {
                                const codes = vehiclesOf(d)
                                    .map(unitOf)
                                    .filter((u) => u !== undefined)
                                    .map((u) => u.device_code)
                                return codes.length ? (
                                    <span className="font-mono">{codes.join(', ')}</span>
                                ) : (
                                    <Dash />
                                )
                            },
                        },
                        {
                            header: 'Now',
                            cell: (d) =>
                                onTrip(d) ? (
                                    <StatusChip tone="positive">On a trip</StatusChip>
                                ) : (
                                    <span className="text-on-surface-variant">Not on a trip</span>
                                ),
                        },
                    ]}
                />
            </Section>
        </>
    )
}
