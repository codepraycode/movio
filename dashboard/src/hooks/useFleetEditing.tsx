import { useState, type ReactNode } from 'react'
import {
    acceptDeviceHardware,
    removeDevice,
    updateVehicle,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { UnitDialog } from '../components/fleet/UnitDialog'
import { VehicleDialog } from '../components/fleet/VehicleDialog'
import { Dialog } from '../components/ui/Dialog'
import { useSnackbar } from './useSnackbar'
import type { FleetData } from './useFleetData'

// The two unit actions that need a second look before they happen.
type Confirmation = { kind: 'remove' | 'accept'; device: TapTraceDevice }

// Everything that changes a unit or a vehicle: the set-up form, the vehicle form and the
// "are you sure" dialogs. Fleet's lists and a unit's own screen both use it, so a unit is
// managed the same way wherever the admin opens it. Render `dialogs` once on the page.
export function useFleetEditing(data: FleetData | null, refresh: () => Promise<void>) {
    const showSnackbar = useSnackbar()
    const [unit, setUnit] = useState<TapTraceDevice | null>(null)
    // 'new' opens an empty vehicle form; a vehicle opens it for editing.
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    const [confirming, setConfirming] = useState<Confirmation | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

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

    const dialogs: ReactNode = data && (
        <>
            {unit && (
                <UnitDialog
                    device={unit}
                    devices={data.devices}
                    vehicles={data.vehicles}
                    drivers={data.drivers}
                    routes={data.routes}
                    onClose={() => setUnit(null)}
                    onSaved={saved}
                />
            )}

            {editing && (
                <VehicleDialog
                    vehicle={editing === 'new' ? null : editing}
                    vehicles={data.vehicles}
                    drivers={data.drivers}
                    routes={data.routes}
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
        </>
    )

    return {
        busyId,
        dialogs,
        manageUnit: setUnit,
        editVehicle: setEditing,
        addVehicle: () => setEditing('new'),
        askRemove: (device: TapTraceDevice) => setConfirming({ kind: 'remove', device }),
        askAccept: (device: TapTraceDevice) => setConfirming({ kind: 'accept', device }),
        toggleActive,
    }
}
