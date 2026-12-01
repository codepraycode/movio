import { useState } from 'react'
import { registerDevice, updateDevice, type TapTraceDevice, type Vehicle } from '../lib/api'
import { Banner } from './ui/Banner'
import { Dialog } from './ui/Dialog'
import { SelectField, TextField } from './ui/Field'

// Registers a unit that has reached the system, or edits one already registered.
export function DeviceDialog({
    device,
    devices,
    vehicles,
    onClose,
    onSaved,
}: {
    device: TapTraceDevice
    devices: TapTraceDevice[]
    vehicles: Vehicle[]
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const editing = device.status === 'registered'
    const [vehicleId, setVehicleId] = useState(device.vehicle_id ?? '')
    const [simNumber, setSimNumber] = useState(device.sim_number ?? '')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    // Which registered unit already sits on a vehicle (not counting the one in the form).
    function unitOn(vehicle: Vehicle): TapTraceDevice | undefined {
        return devices.find(
            (d) =>
                d.status === 'registered' &&
                d.vehicle_id === vehicle.vehicle_id &&
                d.device_id !== device.device_id
        )
    }

    async function handleSubmit() {
        setSaving(true)
        setFormError(null)
        try {
            const details = { vehicle_id: vehicleId || null, sim_number: simNumber.trim() || null }
            const save = editing ? updateDevice : registerDevice
            await save(device.device_id, details)
            onSaved(`${device.device_code} ${editing ? 'saved' : 'registered'}.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the unit.')
            setSaving(false)
        }
    }

    return (
        <Dialog
            title={`${editing ? 'Edit' : 'Register'} ${device.device_code}`}
            submitLabel={editing ? 'Save changes' : 'Register unit'}
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
        >
            <SelectField
                label="Vehicle"
                value={vehicleId}
                onChange={(e) => setVehicleId(e.target.value)}
            >
                <option value="">Not fitted yet</option>
                {vehicles
                    .filter((v) => v.is_active || v.vehicle_id === vehicleId)
                    .map((v) => {
                        const other = unitOn(v)
                        return (
                            <option key={v.vehicle_id} value={v.vehicle_id} disabled={!!other}>
                                {v.plate_number}
                                {other ? ` (has ${other.device_code})` : ''}
                            </option>
                        )
                    })}
            </SelectField>
            <TextField
                label="SIM phone number"
                type="tel"
                maxLength={20}
                value={simNumber}
                onChange={(e) => setSimNumber(e.target.value)}
                placeholder="Optional"
                className="font-mono"
            />
            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
