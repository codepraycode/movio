import { Segmented } from './Segmented'
import type { PeriodDays } from '../../lib/api'

export function PeriodPicker({
    value,
    onChange,
}: {
    value: PeriodDays
    onChange: (value: PeriodDays) => void
}) {
    return (
        <Segmented
            label="Period"
            value={value}
            onChange={onChange}
            options={[
                { value: '7', label: '7 days' },
                { value: '30', label: '30 days' },
                { value: '90', label: '90 days' },
                { value: 'all', label: 'All time' },
            ]}
        />
    )
}
