import { useState, type ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { CheckCircle2, CircleSlash, Cpu, Plus } from 'lucide-react'
import {
    acceptDeviceHardware,
    getDevices,
    getDrivers,
    getRoutes,
    getVehicles,
    removeDevice,
    updateVehicle,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { HardwareList } from '../components/fleet/HardwareList'
import { LastSeen } from '../components/fleet/LastSeen'
import { UnitDialog } from '../components/fleet/UnitDialog'
import { UnitTable } from '../components/fleet/UnitTable'
import { VehicleDialog } from '../components/fleet/VehicleDialog'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { DataTable } from '../components/ui/DataTable'
import { Dialog } from '../components/ui/Dialog'
import { Card, Page } from '../components/ui/Page'
import { Section } from '../components/ui/Section'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatTile } from '../components/ui/StatTile'
import { StatusChip } from '../components/ui/StatusChip'
import { Tabs } from '../components/ui/Tabs'
import FleetCards from './FleetCards'
import { useAutoRefresh } from '../hooks/useAutoRefresh'
import { useDeviceHealth } from '../hooks/useDeviceHealth'
import { useQueryParam } from '../hooks/useQueryParam'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'

// How often the page asks again, so a unit that has just been switched on appears by itself.
const REFRESH_MS = 5000

const loadFleet = () => Promise.all([getDevices(), getVehicles(), getDrivers(), getRoutes()])

// The two unit actions that need a second look before they happen.
type Confirmation = { kind: 'remove' | 'accept'; device: TapTraceDevice }

const FLEET_TABS = ['units', 'cards'] as const

export default function Fleet() {
    const [tab, setTab] = useQueryParam('tab', FLEET_TABS)
    const tabs = (
        <Tabs
            label="Fleet sections"
            value={tab}
            onChange={setTab}
            tabs={[
                { value: 'units', label: 'Units & vehicles' },
                { value: 'cards', label: 'Cards' },
            ]}
        />
    )
    return tab === 'cards' ? <FleetCards tabs={tabs} /> : <Units tabs={tabs} />
}

function Units({ tabs }: { tabs: ReactNode }) {
    const { data, error, refresh } = useResource(loadFleet, 'Could not load the fleet.')
    useAutoRefresh(refresh, REFRESH_MS)
    useDeviceHealth(refresh)
    const showSnackbar = useSnackbar()
    const [unit, setUnit] = useState<TapTraceDevice | null>(null)
    // 'new' opens an empty vehicle form; a vehicle opens it for editing.
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    const [confirming, setConfirming] = useState<Confirmation | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

    const [devices, vehicles, drivers, routes] = data ?? [[], [], [], []]
    const waiting = devices.filter((d) => d.status === 'pending')
    const registered = devices.filter((d) => d.status === 'registered')
    const removed = devices.filter((d) => d.status === 'removed')
    const fitted = new Set(registered.map((d) => d.vehicle_id))
    const withoutUnit = vehicles.filter((v) => !fitted.has(v.vehicle_id))
    const inService = vehicles.filter((v) => v.is_active)

    // Runs a change, then reloads. The backend's message is shown if it refuses.
    async function change(id: string, action: () => Promise<unknown>, done: string) {
        setBusyId(id)
        try {
            await action()
            showSnackbar(done)
            await refresh()
        } catch (err) {
            showSnackbar(
                err instanceof Error ? err.message : 'Could not make that change.',
                'error'
            )
        } finally {
            setBusyId(null)
        }
    }

    function runConfirmed({ kind, device }: Confirmation) {
        setConfirming(null)
        if (kind === 'remove') {
            change(
                device.device_id,
                () => removeDevice(device.device_id),
                `${device.device_code} removed.`
            )
        } else {
            change(
                device.device_id,
                () => acceptDeviceHardware(device.device_id),
                'New hardware accepted.'
            )
        }
    }

    const toggleActive = (v: Vehicle) =>
        change(
            v.vehicle_id,
            () => updateVehicle(v.vehicle_id, { is_active: !v.is_active }),
            `${v.plate_number} ${v.is_active ? 'deactivated' : 'reactivated'}.`
        )

    const saved = async (message: string) => {
        setUnit(null)
        setEditing(null)
        showSnackbar(message)
        await refresh()
    }

    const removeButton = (device: TapTraceDevice) => (
        <Button
            size="sm"
            variant="dangerText"
            disabled={busyId === device.device_id}
            onClick={() => setConfirming({ kind: 'remove', device })}
        >
            Remove
        </Button>
    )

    return (
        <Page
            title="Fleet"
            description="TapTrace units, the vehicles they ride in, and who drives them."
            action={
                <Button
                    variant="outlined"
                    icon={Plus}
                    onClick={() => setEditing('new')}
                    disabled={!data}
                >
                    Add vehicle
                </Button>
            }
        >
            {tabs}

            {error && <Banner>{error}</Banner>}

            {!data ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : (
                <>
                    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                        <StatTile label="Units registered" value={registered.length} />
                        <StatTile label="Units waiting" value={waiting.length} />
                        <StatTile
                            label="Vehicles in service"
                            value={inService.length}
                            note={`${inService.filter((v) => fitted.has(v.vehicle_id)).length} with a unit`}
                        />
                        <StatTile
                            label="Vehicles without a driver"
                            value={inService.filter((v) => !v.assigned_driver_id).length}
                        />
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

                    {waiting.length > 0 && (
                        <section className="space-y-2">
                            <h2 className="text-base font-semibold">
                                New units waiting to be set up
                            </h2>
                            {waiting.map((d) => (
                                <Card
                                    key={d.device_id}
                                    className="border-primary flex flex-wrap items-center justify-between gap-4 p-4"
                                >
                                    <div>
                                        <p className="font-mono font-medium">{d.device_code}</p>
                                        <p className="text-on-surface-variant mt-0.5 mb-2 text-xs">
                                            First seen <LastSeen at={d.first_seen_at} /> · last seen{' '}
                                            <LastSeen at={d.last_seen} />
                                        </p>
                                        <HardwareList device={d} />
                                    </div>
                                    <div className="flex gap-2">
                                        {removeButton(d)}
                                        <Button size="sm" onClick={() => setUnit(d)}>
                                            Set up
                                        </Button>
                                    </div>
                                </Card>
                            ))}
                        </section>
                    )}

                    <Section
                        title="TapTrace units"
                        description="A new unit appears above the first time it reaches MovIO. It works once it is registered."
                        flush
                    >
                        {registered.length === 0 ? (
                            <EmptyState icon={Cpu} title="No registered unit">
                                Give a unit its code and flespi token, then switch it on.
                            </EmptyState>
                        ) : (
                            <UnitTable
                                units={registered}
                                vehicles={vehicles}
                                busyId={busyId}
                                onManage={setUnit}
                                onEditVehicle={setEditing}
                                onRemove={(device) => setConfirming({ kind: 'remove', device })}
                                onAccept={(device) => setConfirming({ kind: 'accept', device })}
                            />
                        )}
                    </Section>

                    <Section
                        title="Vehicles without a unit"
                        description="MovIO can't track these or take taps on them."
                        flush
                    >
                        <DataTable
                            rows={withoutUnit}
                            rowKey={(v) => v.vehicle_id}
                            empty="Every vehicle has a unit."
                            columns={[
                                {
                                    header: 'Plate',
                                    cell: (v) => (
                                        <span className="font-mono">{v.plate_number}</span>
                                    ),
                                },
                                {
                                    header: 'Type',
                                    cell: (v) =>
                                        `${VEHICLE_TYPE_LABEL[v.vehicle_type]} · ${v.capacity} seats`,
                                },
                                { header: 'Driver', cell: (v) => v.driver_name ?? '—' },
                                {
                                    header: 'Status',
                                    cell: (v) => (
                                        <StatusChip
                                            tone={v.is_active ? 'positive' : 'neutral'}
                                            icon={v.is_active ? CheckCircle2 : CircleSlash}
                                        >
                                            {v.is_active ? 'In service' : 'Deactivated'}
                                        </StatusChip>
                                    ),
                                },
                                {
                                    header: '',
                                    cell: (v) => (
                                        <span className="flex justify-end">
                                            <Button
                                                size="sm"
                                                variant="text"
                                                onClick={() => setEditing(v)}
                                            >
                                                Edit
                                            </Button>
                                            <Button
                                                size="sm"
                                                variant={v.is_active ? 'dangerText' : 'text'}
                                                disabled={busyId === v.vehicle_id}
                                                onClick={() => toggleActive(v)}
                                            >
                                                {v.is_active ? 'Deactivate' : 'Reactivate'}
                                            </Button>
                                        </span>
                                    ),
                                },
                            ]}
                        />
                    </Section>

                    <Section
                        title="Drivers"
                        description={
                            <>
                                Accounts with the driver role, set in{' '}
                                <Link to="/settings?tab=access" className="text-primary underline">
                                    Settings
                                </Link>
                                .
                            </>
                        }
                        flush
                    >
                        <DataTable
                            rows={drivers}
                            rowKey={(d) => d.user_id}
                            empty="No drivers yet."
                            columns={[
                                { header: 'Name', cell: (d) => d.full_name ?? d.username },
                                { header: 'Email', cell: (d) => d.email },
                                {
                                    header: 'Drives',
                                    cell: (d) => {
                                        const plates = vehicles
                                            .filter((v) => v.assigned_driver_id === d.user_id)
                                            .map((v) => v.plate_number)
                                        return plates.length ? (
                                            <span className="font-mono">{plates.join(', ')}</span>
                                        ) : (
                                            <span className="text-on-surface-variant">
                                                No vehicle
                                            </span>
                                        )
                                    },
                                },
                            ]}
                        />
                    </Section>

                    {removed.length > 0 && (
                        <Section title="Removed units" flush>
                            <ul className="divide-outline-variant border-outline-variant divide-y border-t">
                                {removed.map((d) => (
                                    <li
                                        key={d.device_id}
                                        className="flex flex-wrap items-center justify-between gap-3 px-5 py-2.5"
                                    >
                                        <p className="text-on-surface-variant">
                                            <span className="font-mono">{d.device_code}</span>
                                            <span className="ml-3 text-xs">
                                                last seen <LastSeen at={d.last_seen} />
                                            </span>
                                        </p>
                                        <Button size="sm" variant="text" onClick={() => setUnit(d)}>
                                            Register again
                                        </Button>
                                    </li>
                                ))}
                            </ul>
                        </Section>
                    )}
                </>
            )}

            {unit && (
                <UnitDialog
                    device={unit}
                    devices={devices}
                    vehicles={vehicles}
                    drivers={drivers}
                    routes={routes}
                    onClose={() => setUnit(null)}
                    onSaved={saved}
                />
            )}

            {editing && (
                <VehicleDialog
                    vehicle={editing === 'new' ? null : editing}
                    vehicles={vehicles}
                    drivers={drivers}
                    routes={routes}
                    onClose={() => setEditing(null)}
                    onSaved={saved}
                />
            )}

            {confirming && (
                <Dialog
                    title={
                        confirming.kind === 'remove'
                            ? `Remove ${confirming.device.device_code}?`
                            : `Accept new hardware for ${confirming.device.device_code}?`
                    }
                    description={
                        confirming.kind === 'remove'
                            ? 'It will no longer be allowed to work. To stop it connecting at all, also delete its token in flespi.'
                            : 'Only do this if you know the part was replaced.'
                    }
                    submitLabel={
                        confirming.kind === 'remove' ? 'Remove unit' : 'Accept new hardware'
                    }
                    destructive={confirming.kind === 'remove'}
                    onClose={() => setConfirming(null)}
                    onSubmit={() => runConfirmed(confirming)}
                />
            )}
        </Page>
    )
}
