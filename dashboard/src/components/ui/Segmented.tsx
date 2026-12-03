import { Check } from 'lucide-react'
import { cn } from '../../lib/cn'

interface Option<T extends string> {
    value: T
    label: string
    count?: number
}

// Material filter chips: pick one of a few views of the same list.
export function Segmented<T extends string>({
    label,
    options,
    value,
    onChange,
}: {
    label: string
    options: Option<T>[]
    value: T
    onChange: (value: T) => void
}) {
    return (
        <div role="group" aria-label={label} className="flex flex-wrap gap-2">
            {options.map((option) => {
                const selected = option.value === value
                return (
                    <button
                        key={option.value}
                        type="button"
                        aria-pressed={selected}
                        onClick={() => onChange(option.value)}
                        className={cn(
                            'inline-flex h-10 items-center gap-1.5 rounded-full border px-3.5 text-[13px] font-medium transition-colors lg:h-8',
                            selected
                                ? 'bg-primary-container text-on-primary-container border-transparent'
                                : 'border-outline-variant text-on-surface-variant hover:bg-surface-low'
                        )}
                    >
                        {selected && <Check className="h-3.5 w-3.5" aria-hidden="true" />}
                        {option.label}
                        {option.count !== undefined && (
                            <span className="font-mono text-xs opacity-70">{option.count}</span>
                        )}
                    </button>
                )
            })}
        </div>
    )
}
