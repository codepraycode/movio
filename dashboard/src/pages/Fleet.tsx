import { useState } from 'react'
import { Plus } from 'lucide-react'
import {
    acceptDeviceHardware,
    getDevices,
    getDrivers,
    getFleet,
    getRoutes,
    getVehicles,
    removeDevice,
    updateVehicle,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { DriversTab } from '../components/fleet/DriversTab'
import { UnitDialog } from '../components/fleet/UnitDialog'
import { UnitsTab } from '../components/fleet/UnitsTab'
import { VehicleDialog } from '../components/fleet/VehicleDialog'
import { VehiclesTab } from '../components/fleet/VehiclesTab'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Card, Page } from '../components/ui/Page'
import { LoadingRows } from '../components/ui/States'
import { Tabs } from '../components/ui/Tabs'
import { useAutoRefresh } from '../hooks/useAutoRefresh'
import { useDeviceHealth } from '../hooks/useDeviceHealth'
import { useQueryParam } from '../hooks/useQueryParam'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'

// How often the page asks again, so a unit that has just been switched on appears by itself.
const REFRESH_MS = 5000

// The three tabs share one load: a unit's row needs its vehicle and driver, a vehicle's
// row its unit, and a driver's row both. /admin/fleet says which units are on a trip.
const loadFleet = () =>
    Promise.all([getDevices(), getVehicles(), getDrivers(), getRoutes(), getFleet()])

// The two unit actions that need a second look before they happen.
type Confirmation = { kind: 'remove' | 'accept'; device: TapTraceDevice }

// 'cards' was a tab until 3 Dec 2026; card reading now lives in a unit's details,
// so an old link falls back to the first tab.
const FLEET_TABS = ['units', 'vehicles', 'drivers'] as const

export default function Fleet() {
    const [tab, setTab] = useQueryParam('tab', FLEET_TABS)
    const { data, error, refresh } = useResource(loadFleet, 'Could not load the fleet.')
    useAutoRefresh(refresh, REFRESH_MS)
    useDeviceHealth(refresh)
    const showSnackbar = useSnackbar()
    const [unit, setUnit] = useState<TapTraceDevice | null>(null)
    // 'new' opens an empty vehicle form; a vehicle opens it for editing.
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    const [confirming, setConfirming] = useState<Confirmation | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

    const [devices, vehicles, drivers, routes, fleet] = data ?? [[], [], [], [], []]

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

    const waiting = devices.filter((d) => d.status === 'pending').length

    return (
        <Page
            title="Fleet"
            description="TapTrace units, the vehicles they ride in, and who drives them."
            action={
                tab === 'vehicles' && (
                    <Button
                        variant="outlined"
                        icon={Plus}
                        onClick={() => setEditing('new')}
                        disabled={!data}
                    >
                        Add vehicle
                    </Button>
                )
            }
        >
            <Tabs
                label="Fleet sections"
                value={tab}
                onChange={setTab}
                tabs={[
                    // The count on Units is the number waiting for an admin.
                    { value: 'units', label: 'TapTrace units', count: waiting },
                    { value: 'vehicles', label: 'Vehicles' },
                    { value: 'drivers', label: 'Drivers' },
                ]}
            />

            {error && <Banner>{error}</Banner>}

            {!data ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : tab === 'units' ? (
                <UnitsTab
                    devices={devices}
                    vehicles={vehicles}
                    fleet={fleet}
                    actions={{
                        busyId,
                        onManage: setUnit,
                        onEditVehicle: setEditing,
                        onRemove: (device) => setConfirming({ kind: 'remove', device }),
                        onAccept: (device) => setConfirming({ kind: 'accept', device }),
                    }}
                />
            ) : tab === 'vehicles' ? (
                <VehiclesTab
                    vehicles={vehicles}
                    devices={devices}
                    fleet={fleet}
                    busyId={busyId}
                    onEdit={setEditing}
                    onToggleActive={toggleActive}
                />
            ) : (
                <DriversTab
                    drivers={drivers}
                    vehicles={vehicles}
                    devices={devices}
                    fleet={fleet}
                    onEditVehicle={setEditing}
                />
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
