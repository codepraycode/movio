import { useState } from 'react'
import {
    saveSustainability,
    type FuelType,
    type SustainabilityAssumptions,
    type VehicleType,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Dialog } from '../ui/Dialog'
import { SelectField, TextField } from '../ui/Field'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'

const TYPES = Object.keys(VEHICLE_TYPE_LABEL) as VehicleType[]
const text = (value: number | null | undefined) => (value == null ? '' : String(value))

// '' = not known yet (leave it out); NaN = typed something that isn't usable.
function parse(raw: string, min: number, max: number): number | undefined {
    if (raw.trim() === '') return undefined
    const value = Number(raw)
    return value >= min && value <= max ? value : NaN
}

function FuelSelect({
    label,
    value,
    onChange,
}: {
    label: string
    value: FuelType | ''
    onChange: (value: FuelType | '') => void
}) {
    return (
        <SelectField
            label={label}
            value={value}
            onChange={(e) => onChange(e.target.value as FuelType | '')}
        >
            <option value="">Not known yet</option>
            <option value="petrol">Petrol</option>
            <option value="diesel">Diesel</option>
        </SelectField>
    )
}

// The figures every estimate rests on. All start empty: none of them is a default.
export function AssumptionsDialog({
    current,
    onClose,
    onSaved,
}: {
    current: SustainabilityAssumptions
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const [perRide, setPerRide] = useState(text(current.litres_saved_per_ride))
    const [savedFuel, setSavedFuel] = useState<FuelType | ''>(current.saved_fuel ?? '')
    const [source, setSource] = useState(current.source_note ?? '')
    const [fleet, setFleet] = useState(
        () =>
            Object.fromEntries(
                TYPES.map((type) => [
                    type,
                    {
                        fuel: (current[type]?.fuel ?? '') as FuelType | '',
                        per100: text(current[type]?.litres_per_100km),
                    },
                ])
            ) as Record<VehicleType, { fuel: FuelType | ''; per100: string }>
    )
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    async function handleSubmit() {
        const litresPerRide = parse(perRide, 0.001, 100)
        if (Number.isNaN(litresPerRide)) {
            return setFormError('Litres saved per ride must be between 0.001 and 100.')
        }
        const assumptions: SustainabilityAssumptions = {
            litres_saved_per_ride: litresPerRide,
            saved_fuel: savedFuel || undefined,
            source_note: source.trim() || undefined,
        }
        for (const type of TYPES) {
            const per100 = parse(fleet[type].per100, 0.1, 200)
            if (Number.isNaN(per100)) {
                return setFormError(
                    `${VEHICLE_TYPE_LABEL[type]}: litres per 100 km must be between 0.1 and 200.`
                )
            }
            assumptions[type] = { fuel: fleet[type].fuel || undefined, litres_per_100km: per100 }
        }

        setSaving(true)
        setFormError(null)
        try {
            await saveSustainability(assumptions)
            onSaved('Figures saved.')
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the figures.')
            setSaving(false)
        }
    }

    return (
        <Dialog
            title="Figures behind the estimates"
            description="Leave a box empty if you don't have a real figure. Its estimate then stays blank."
            submitLabel="Save figures"
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
            wide
        >
            <fieldset className="space-y-3">
                <legend className="mb-2 font-semibold">Shared rides</legend>
                <div className="grid gap-3 sm:grid-cols-2">
                    <TextField
                        label="Litres saved per ride"
                        inputMode="decimal"
                        value={perRide}
                        onChange={(e) => setPerRide(e.target.value)}
                    />
                    <FuelSelect
                        label="Fuel that is saved"
                        value={savedFuel}
                        onChange={setSavedFuel}
                    />
                </div>
            </fieldset>

            <fieldset className="space-y-3">
                <legend className="mb-2 font-semibold">Fleet fuel use</legend>
                {TYPES.map((type) => (
                    <div key={type} className="grid gap-3 sm:grid-cols-2">
                        <FuelSelect
                            label={`${VEHICLE_TYPE_LABEL[type]} fuel`}
                            value={fleet[type].fuel}
                            onChange={(fuel) =>
                                setFleet((f) => ({ ...f, [type]: { ...f[type], fuel } }))
                            }
                        />
                        <TextField
                            label={`${VEHICLE_TYPE_LABEL[type]} litres per 100 km`}
                            inputMode="decimal"
                            value={fleet[type].per100}
                            onChange={(e) =>
                                setFleet((f) => ({
                                    ...f,
                                    [type]: { ...f[type], per100: e.target.value },
                                }))
                            }
                        />
                    </div>
                ))}
            </fieldset>

            <TextField
                label="Where these figures come from"
                maxLength={300}
                value={source}
                onChange={(e) => setSource(e.target.value)}
                placeholder="e.g. who said it, and when"
            />
            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
