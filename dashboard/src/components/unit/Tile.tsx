import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

// One live figure of a unit: a label with an icon, the value, a line saying what it means,
// and optionally a trend. `stale` fades it when the figure is from an offline unit's last report.
export function Tile({
    icon: Icon,
    label,
    value,
    note,
    tone = 'neutral',
    stale,
    children,
}: {
    icon: LucideIcon
    label: string
    value: ReactNode
    note?: ReactNode
    tone?: 'neutral' | 'positive' | 'warning' | 'error'
    stale?: boolean
    children?: ReactNode
}) {
    return (
        <div
            className={cn(
                'bg-surface-lowest border-outline-variant flex min-w-0 flex-col rounded-2xl border p-4',
                stale && 'opacity-60'
            )}
        >
            <p className="text-on-surface-variant flex items-center gap-1.5 text-[13px]">
                <Icon className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="truncate">{label}</span>
            </p>
            <p
                className={cn(
                    'mt-2 text-2xl leading-tight font-semibold break-words',
                    tone === 'error' && 'text-error',
                    tone === 'warning' && 'text-warning',
                    tone === 'positive' && 'text-primary'
                )}
            >
                {value}
            </p>
            {note && (
                <p className="text-on-surface-variant mt-1 text-xs leading-snug break-words">
                    {note}
                </p>
            )}
            {children && <div className="mt-auto pt-3">{children}</div>}
        </div>
    )
}
