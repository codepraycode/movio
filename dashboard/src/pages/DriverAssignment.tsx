import { useState } from 'react'
import { Bus } from 'lucide-react'
import { assignDriver, getDrivers, getVehicles, type DriverUser, type Vehicle } from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { SelectField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'

const loadAssignments = () => Promise.all([getVehicles(), getDrivers()])

export default function DriverAssignment() {
    const { data, error, refresh } = useResource(
        loadAssignments,
        'Could not load vehicles and drivers.'
    )
    const [vehicles, drivers] = data ?? [null, null]
    const showSnackbar = useSnackbar()
    const [assigning, setAssigning] = useState<Vehicle | null>(null)
    const [unassigningId, setUnassigningId] = useState<string | null>(null)

    async function handleUnassign(vehicle: Vehicle) {
        setUnassigningId(vehicle.vehicle_id)
        try {
            await assignDriver(vehicle.vehicle_id, null)
            await refresh()
            showSnackbar(`Driver removed from ${vehicle.plate_number}.`)
        } catch {
            showSnackbar('Could not unassign that driver. Try again.', 'error')
        } finally {
            setUnassigningId(null)
        }
    }

    return (
        <Page
            title="Driver Assignment"
            description="Link a driver to a vehicle so trips start with the correct assignment."
            narrow
        >
            {error && <Banner>{error}</Banner>}
            {drivers?.length === 0 && (
                <Banner tone="info">
                    No drivers yet. Make an account a driver in the database (db/roles.sql).
                </Banner>
            )}

            <Card>
                {!vehicles ? (
                    !error && <LoadingRows />
                ) : vehicles.length === 0 ? (
                    <EmptyState icon={Bus} title="No vehicles yet">
                        Add a vehicle first, then assign its driver here.
                    </EmptyState>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Vehicle</th>
                                    <th className="max-sm:hidden">Type</th>
                                    <th>Assigned driver</th>
                                    <th>
                                        <span className="sr-only">Actions</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {vehicles.map((v) => (
                                    <tr key={v.vehicle_id}>
                                        <td className="font-mono whitespace-nowrap">
                                            {v.plate_number}
                                        </td>
                                        <td className="max-sm:hidden">
                                            {VEHICLE_TYPE_LABEL[v.vehicle_type]}
                                        </td>
                                        <td>
                                            {v.assigned_driver_id ? (
                                                v.driver_name
                                            ) : (
                                                <StatusChip tone="warning">Unassigned</StatusChip>
                                            )}
                                        </td>
                                        <td className="text-right whitespace-nowrap">
                                            <Button
                                                size="sm"
                                                variant={v.assigned_driver_id ? 'text' : 'tonal'}
                                                disabled={!drivers?.length}
                                                onClick={() => setAssigning(v)}
                                            >
                                                {v.assigned_driver_id ? 'Change' : 'Assign driver'}
                                            </Button>
                                            {v.assigned_driver_id && (
                                                <Button
                                                    size="sm"
                                                    variant="dangerText"
                                                    disabled={unassigningId === v.vehicle_id}
                                                    onClick={() => handleUnassign(v)}
                                                >
                                                    Unassign
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {assigning && drivers && (
                <AssignDialog
                    vehicle={assigning}
                    vehicles={vehicles ?? []}
                    drivers={drivers}
                    onClose={() => setAssigning(null)}
                    onSaved={async (message) => {
                        setAssigning(null)
                        showSnackbar(message)
                        await refresh()
                    }}
                />
            )}
        </Page>
    )
}

function AssignDialog({
    vehicle,
    vehicles,
    drivers,
    onClose,
    onSaved,
}: {
    vehicle: Vehicle
    vehicles: Vehicle[]
    drivers: DriverUser[]
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const [driverId, setDriverId] = useState(vehicle.assigned_driver_id ?? '')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    async function handleSubmit() {
        if (!driverId) {
            setFormError('Choose a driver.')
            return
        }
        setSaving(true)
        setFormError(null)
        try {
            await assignDriver(vehicle.vehicle_id, driverId)
            onSaved(`Driver assigned to ${vehicle.plate_number}.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not assign driver.')
            setSaving(false)
        }
    }

    // Shown beside a name so the admin sees who already has a vehicle.
    const otherPlates = (id: string) =>
        vehicles
            .filter((v) => v.assigned_driver_id === id && v.vehicle_id !== vehicle.vehicle_id)
            .map((v) => v.plate_number)
            .join(', ')

    return (
        <Dialog
            title={`Driver for ${vehicle.plate_number}`}
            submitLabel="Assign driver"
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
        >
            <SelectField
                label="Driver"
                value={driverId}
                onChange={(e) => setDriverId(e.target.value)}
            >
                <option value="">Select a driver…</option>
                {drivers.map((d) => {
                    const plates = otherPlates(d.user_id)
                    return (
                        <option key={d.user_id} value={d.user_id}>
                            {d.full_name ?? d.username}
                            {plates && ` (on ${plates})`}
                        </option>
                    )
                })}
            </SelectField>
            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
