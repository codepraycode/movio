import type { VehicleType } from '../../lib/api'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { SelectField, TextField } from '../ui/Field'
import type { VehicleDraft } from './vehicle-draft'

export function VehicleFields({
    value,
    onChange,
}: {
    value: VehicleDraft
    onChange: (value: VehicleDraft) => void
}) {
    return (
        <>
            <TextField
                label="Plate number"
                value={value.plate}
                onChange={(e) => onChange({ ...value, plate: e.target.value })}
                placeholder="e.g. FUTA-002"
                className="font-mono"
                autoFocus
            />
            <div className="grid grid-cols-2 gap-3">
                <SelectField
                    label="Type"
                    value={value.type}
                    onChange={(e) => onChange({ ...value, type: e.target.value as VehicleType })}
                >
                    {(Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[]).map((type) => (
                        <option key={type} value={type}>
                            {VEHICLE_TYPE_LABEL[type]}
                        </option>
                    ))}
                </SelectField>
                <TextField
                    label="Seats"
                    type="number"
                    min="1"
                    step="1"
                    value={value.capacity}
                    onChange={(e) => onChange({ ...value, capacity: e.target.value })}
                    placeholder="e.g. 18"
                />
            </div>
        </>
    )
}
