import { useState } from 'react'
import {
    createVehicle,
    registerDevice,
    updateDevice,
    type RouteRecord,
    type TapTraceDevice,
    type UserSummary,
    type Vehicle,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Dialog } from '../ui/Dialog'
import { SelectField, TextField } from '../ui/Field'
import { AssignmentFields } from './AssignmentFields'
import { VehicleFields } from './VehicleFields'
import { assignmentOf, saveAssignment } from './assignment'
import { draftOf, draftProblem } from './vehicle-draft'
import { HardwareList } from './HardwareList'

const NEW_VEHICLE = 'new'

// Everything a unit needs to work, in one form: its vehicle, that vehicle's driver
// and usual route, and the SIM. Used to register a unit and to change it later.
export function UnitDialog({
    device,
    devices,
    vehicles,
    drivers,
    routes,
    onClose,
    onSaved,
}: {
    device: TapTraceDevice
    devices: TapTraceDevice[]
    vehicles: Vehicle[]
    drivers: UserSummary[]
    routes: RouteRecord[]
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const editing = device.status === 'registered'
    const [vehicleId, setVehicleId] = useState(device.vehicle_id ?? '')
    const [newVehicle, setNewVehicle] = useState(() => draftOf(null))
    // A vehicle this form has just added, in case the list hasn't caught up.
    const [added, setAdded] = useState<Vehicle | null>(null)
    const options =
        added && !vehicles.some((v) => v.vehicle_id === added.vehicle_id)
            ? [...vehicles, added]
            : vehicles
    const [assignment, setAssignment] = useState(() =>
        assignmentOf(vehicles.find((v) => v.vehicle_id === device.vehicle_id))
    )
    const [simNumber, setSimNumber] = useState(device.sim_number ?? '')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    // Which registered unit already sits on a vehicle (not counting this one).
    const unitOn = (vehicle: Vehicle) =>
        devices.find(
            (d) =>
                d.status === 'registered' &&
                d.vehicle_id === vehicle.vehicle_id &&
                d.device_id !== device.device_id
        )

    function chooseVehicle(id: string) {
        setVehicleId(id)
        setAssignment(assignmentOf(options.find((v) => v.vehicle_id === id)))
    }

    async function handleSubmit() {
        const problem = vehicleId === NEW_VEHICLE ? draftProblem(newVehicle) : null
        if (problem) return setFormError(problem)

        setSaving(true)
        setFormError(null)
        try {
            let vehicle = options.find((v) => v.vehicle_id === vehicleId) ?? null
            if (vehicleId === NEW_VEHICLE) {
                vehicle = await createVehicle(
                    newVehicle.plate,
                    newVehicle.type,
                    Number(newVehicle.capacity)
                )
                // If a later step fails, trying again must not add it twice.
                setAdded(vehicle)
                setVehicleId(vehicle.vehicle_id)
            }
            if (vehicle) await saveAssignment(vehicle, assignment)

            const details = {
                vehicle_id: vehicle?.vehicle_id ?? null,
                sim_number: simNumber.trim() || null,
            }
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
            title={`${editing ? 'Manage' : 'Set up'} ${device.device_code}`}
            submitLabel={editing ? 'Save changes' : 'Register unit'}
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
        >
            <SelectField
                label="Vehicle it is fitted in"
                value={vehicleId}
                onChange={(e) => chooseVehicle(e.target.value)}
            >
                <option value="">Not fitted yet</option>
                <option value={NEW_VEHICLE}>Add a new vehicle…</option>
                {options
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

            {vehicleId === NEW_VEHICLE && (
                <VehicleFields value={newVehicle} onChange={setNewVehicle} />
            )}

            {vehicleId && (
                <AssignmentFields
                    value={assignment}
                    onChange={setAssignment}
                    vehicleId={vehicleId}
                    vehicles={options}
                    drivers={drivers}
                    routes={routes}
                />
            )}

            <TextField
                label="SIM phone number"
                type="tel"
                maxLength={20}
                value={simNumber}
                onChange={(e) => setSimNumber(e.target.value)}
                placeholder="Optional"
                className="font-mono"
            />

            <div>
                <p className="mb-1 text-[13px] font-medium">Hardware it reports</p>
                <HardwareList device={device} />
            </div>

            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
