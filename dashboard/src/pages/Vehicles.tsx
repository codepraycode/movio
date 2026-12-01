import { useState } from 'react'
import { Bus, CheckCircle2, CircleSlash, Plus } from 'lucide-react'
import {
    createVehicle,
    getVehicles,
    updateVehicle,
    type Vehicle,
    type VehicleType,
} from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { SearchField, SelectField, TextField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'

const VEHICLE_TYPES: VehicleType[] = ['bus', 'cab', 'tricycle']

type Filter = 'all' | 'active' | 'deactivated'

export default function Vehicles() {
    const { data: vehicles, error, refresh } = useResource(getVehicles, 'Could not load vehicles.')
    const showSnackbar = useSnackbar()
    const [filter, setFilter] = useState<Filter>('all')
    const [search, setSearch] = useState('')
    // 'new' opens an empty form; a vehicle opens it for editing.
    const [editing, setEditing] = useState<Vehicle | 'new' | null>(null)
    const [togglingId, setTogglingId] = useState<string | null>(null)

    const activeCount = vehicles?.filter((v) => v.is_active).length
    const visible = vehicles?.filter(
        (v) =>
            (filter === 'all' || v.is_active === (filter === 'active')) &&
            v.plate_number.toLowerCase().includes(search.trim().toLowerCase())
    )

    async function toggleActive(vehicle: Vehicle) {
        setTogglingId(vehicle.vehicle_id)
        try {
            await updateVehicle(vehicle.vehicle_id, { is_active: !vehicle.is_active })
            await refresh()
            showSnackbar(
                `${vehicle.plate_number} ${vehicle.is_active ? 'deactivated' : 'reactivated'}.`
            )
        } catch {
            showSnackbar('Could not update that vehicle. Try again.', 'error')
        } finally {
            setTogglingId(null)
        }
    }

    return (
        <Page
            title="Vehicles"
            description="The fleet available to be assigned to trips."
            action={
                <Button icon={Plus} onClick={() => setEditing('new')}>
                    New vehicle
                </Button>
            }
        >
            <div className="flex flex-wrap items-center justify-between gap-3">
                <Segmented
                    label="Vehicle status"
                    value={filter}
                    onChange={setFilter}
                    options={[
                        { value: 'all', label: 'All', count: vehicles?.length },
                        { value: 'active', label: 'Active', count: activeCount },
                        {
                            value: 'deactivated',
                            label: 'Deactivated',
                            count: vehicles?.filter((v) => !v.is_active).length,
                        },
                    ]}
                />
                <SearchField label="Search plate number" value={search} onChange={setSearch} />
            </div>

            {error && <Banner>{error}</Banner>}

            <Card>
                {!visible ? (
                    !error && <LoadingRows />
                ) : visible.length === 0 ? (
                    <EmptyState
                        icon={Bus}
                        title={vehicles?.length ? 'No vehicle matches' : 'No vehicles yet'}
                    >
                        {vehicles?.length
                            ? 'Try another plate number or filter.'
                            : 'Add the first vehicle to assign drivers and TapTrace units to it.'}
                    </EmptyState>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Plate</th>
                                    <th>Type</th>
                                    <th>Capacity</th>
                                    <th>Driver</th>
                                    <th>Status</th>
                                    <th>
                                        <span className="sr-only">Actions</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map((v) => (
                                    <tr key={v.vehicle_id}>
                                        <td className="font-mono whitespace-nowrap">
                                            {v.plate_number}
                                        </td>
                                        <td>{VEHICLE_TYPE_LABEL[v.vehicle_type]}</td>
                                        <td className="font-mono">{v.capacity}</td>
                                        <td>
                                            {v.assigned_driver_id ? (
                                                v.driver_name
                                            ) : (
                                                <span className="text-on-surface-variant">
                                                    Unassigned
                                                </span>
                                            )}
                                        </td>
                                        <td>
                                            <StatusChip
                                                tone={v.is_active ? 'positive' : 'neutral'}
                                                icon={v.is_active ? CheckCircle2 : CircleSlash}
                                            >
                                                {v.is_active ? 'Active' : 'Deactivated'}
                                            </StatusChip>
                                        </td>
                                        <td className="text-right whitespace-nowrap">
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
                                                disabled={togglingId === v.vehicle_id}
                                                onClick={() => toggleActive(v)}
                                            >
                                                {v.is_active ? 'Deactivate' : 'Reactivate'}
                                            </Button>
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {editing && (
                <VehicleDialog
                    vehicle={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={async (message) => {
                        setEditing(null)
                        showSnackbar(message)
                        await refresh()
                    }}
                />
            )}
        </Page>
    )
}

function VehicleDialog({
    vehicle,
    onClose,
    onSaved,
}: {
    vehicle: Vehicle | null // null = create
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const [plateNumber, setPlateNumber] = useState(vehicle?.plate_number ?? '')
    const [vehicleType, setVehicleType] = useState<VehicleType>(vehicle?.vehicle_type ?? 'bus')
    const [capacity, setCapacity] = useState(vehicle ? String(vehicle.capacity) : '')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    async function handleSubmit() {
        if (!plateNumber.trim()) {
            setFormError('Plate number is required.')
            return
        }
        const parsedCapacity = Number(capacity)
        if (!Number.isInteger(parsedCapacity) || parsedCapacity <= 0) {
            setFormError('Capacity must be a positive whole number.')
            return
        }

        setSaving(true)
        setFormError(null)
        try {
            if (vehicle) {
                await updateVehicle(vehicle.vehicle_id, {
                    plate_number: plateNumber,
                    vehicle_type: vehicleType,
                    capacity: parsedCapacity,
                })
            } else {
                await createVehicle(plateNumber, vehicleType, parsedCapacity)
            }
            onSaved(`${plateNumber} saved.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save vehicle.')
            setSaving(false)
        }
    }

    return (
        <Dialog
            title={vehicle ? 'Edit vehicle' : 'New vehicle'}
            submitLabel={vehicle ? 'Save changes' : 'Create vehicle'}
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
        >
            <TextField
                label="Plate number"
                value={plateNumber}
                onChange={(e) => setPlateNumber(e.target.value)}
                placeholder="e.g. FUTA-002"
                className="font-mono"
                autoFocus
            />
            <div className="grid grid-cols-2 gap-3">
                <SelectField
                    label="Type"
                    value={vehicleType}
                    onChange={(e) => setVehicleType(e.target.value as VehicleType)}
                >
                    {VEHICLE_TYPES.map((type) => (
                        <option key={type} value={type}>
                            {VEHICLE_TYPE_LABEL[type]}
                        </option>
                    ))}
                </SelectField>
                <TextField
                    label="Capacity"
                    type="number"
                    min="1"
                    step="1"
                    value={capacity}
                    onChange={(e) => setCapacity(e.target.value)}
                    placeholder="e.g. 40"
                />
            </div>
            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
