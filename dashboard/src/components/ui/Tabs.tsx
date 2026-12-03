import { cn } from '../../lib/cn'

interface Tab<T extends string> {
    value: T
    label: string
    count?: number
}

// Switches between the parts of one module.
export function Tabs<T extends string>({
    label,
    tabs,
    value,
    onChange,
    className,
    compact = false,
}: {
    label: string
    tabs: Tab<T>[]
    value: T
    onChange: (value: T) => void
    className?: string
    // Tighter spacing, for a narrow side panel.
    compact?: boolean
}) {
    return (
        <div
            role="tablist"
            aria-label={label}
            className={cn(
                'border-outline-variant flex overflow-x-auto overflow-y-hidden border-b',
                className
            )}
        >
            {tabs.map((tab) => {
                const selected = tab.value === value
                return (
                    <button
                        key={tab.value}
                        type="button"
                        role="tab"
                        aria-selected={selected}
                        onClick={() => onChange(tab.value)}
                        className={cn(
                            '-mb-px flex h-12 shrink-0 items-center justify-center border-b-2 font-medium whitespace-nowrap transition-colors focus-visible:-outline-offset-2 max-sm:flex-auto sm:h-11',
                            compact ? 'gap-1.5 px-2.5' : 'gap-2 px-3 sm:px-4',
                            selected
                                ? 'border-primary text-primary'
                                : 'text-on-surface-variant hover:text-on-surface border-transparent'
                        )}
                    >
                        {tab.label}
                        {!!tab.count && (
                            <span className="bg-surface-container text-on-surface-variant min-w-5 rounded-full px-1.5 font-mono text-[11px] leading-5">
                                {tab.count}
                            </span>
                        )}
                    </button>
                )
            })}
        </div>
    )
}
