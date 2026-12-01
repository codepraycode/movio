import { useState } from 'react'
import {
    createVehicle,
    updateVehicle,
    type RouteRecord,
    type UserSummary,
    type Vehicle,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Dialog } from '../ui/Dialog'
import { AssignmentFields } from './AssignmentFields'
import { VehicleFields } from './VehicleFields'
import { assignmentOf, saveAssignment } from './assignment'
import { draftOf, draftProblem } from './vehicle-draft'

export function VehicleDialog({
    vehicle,
    vehicles,
    drivers,
    routes,
    onClose,
    onSaved,
}: {
    vehicle: Vehicle | null // null = a new one
    vehicles: Vehicle[]
    drivers: UserSummary[]
    routes: RouteRecord[]
    onClose: () => void
    onSaved: (message: string) => void
}) {
    // The vehicle as saved. A new one gets this as soon as it is created, so that
    // trying again after a later failure edits it instead of adding it twice.
    const [saved, setSaved] = useState(vehicle)
    const [draft, setDraft] = useState(() => draftOf(vehicle))
    const [assignment, setAssignment] = useState(() => assignmentOf(vehicle))
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    async function handleSubmit() {
        const problem = draftProblem(draft)
        if (problem) return setFormError(problem)

        setSaving(true)
        setFormError(null)
        const capacity = Number(draft.capacity)
        try {
            const details = saved
                ? await updateVehicle(saved.vehicle_id, {
                      plate_number: draft.plate,
                      vehicle_type: draft.type,
                      capacity,
                  })
                : await createVehicle(draft.plate, draft.type, capacity)
            setSaved(details)
            await saveAssignment(details, assignment)
            onSaved(`${details.plate_number} saved.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the vehicle.')
            setSaving(false)
        }
    }

    return (
        <Dialog
            title={vehicle ? `Edit ${vehicle.plate_number}` : 'New vehicle'}
            submitLabel={vehicle ? 'Save changes' : 'Add vehicle'}
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
        >
            <VehicleFields value={draft} onChange={setDraft} />
            <AssignmentFields
                value={assignment}
                onChange={setAssignment}
                vehicleId={saved?.vehicle_id ?? ''}
                vehicles={vehicles}
                drivers={drivers}
                routes={routes}
            />
            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
