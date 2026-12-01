import type { RouteRecord, UserSummary, Vehicle } from '../../lib/api'
import { SelectField } from '../ui/Field'
import type { Assignment } from './assignment'

export function AssignmentFields({
    value,
    onChange,
    vehicleId,
    vehicles,
    drivers,
    routes,
}: {
    value: Assignment
    onChange: (value: Assignment) => void
    vehicleId: string // the vehicle being assigned ('' for a new one)
    vehicles: Vehicle[]
    drivers: UserSummary[]
    routes: RouteRecord[]
}) {
    // Shown beside a name so the admin sees who already has a vehicle.
    const otherPlates = (driverId: string) =>
        vehicles
            .filter((v) => v.assigned_driver_id === driverId && v.vehicle_id !== vehicleId)
            .map((v) => v.plate_number)
            .join(', ')

    return (
        <>
            <SelectField
                label="Driver"
                hint="A trip started on the unit is recorded under this driver. Without one, trips don't start."
                value={value.driverId}
                onChange={(e) => onChange({ ...value, driverId: e.target.value })}
            >
                <option value="">No driver</option>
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
            <SelectField
                label="Usual route"
                hint="Given to each trip started on the unit. It can be changed per trip in the Control Room."
                value={value.routeId}
                onChange={(e) => onChange({ ...value, routeId: e.target.value })}
            >
                <option value="">No usual route</option>
                {routes
                    .filter((r) => r.is_active || r.route_id === value.routeId)
                    .map((r) => (
                        <option key={r.route_id} value={r.route_id}>
                            {r.route_name}
                        </option>
                    ))}
            </SelectField>
        </>
    )
}
