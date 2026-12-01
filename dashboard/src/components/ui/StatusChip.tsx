import type { LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

export type Tone = 'positive' | 'warning' | 'error' | 'neutral'

const TONES: Record<Tone, string> = {
    positive: 'bg-primary-container text-on-primary-container',
    warning: 'bg-warning-container text-on-warning-container',
    error: 'bg-error-container text-on-error-container',
    neutral: 'bg-surface-container text-on-surface-variant',
}

// State is always word + icon, never colour alone.
export function StatusChip({
    tone,
    icon: Icon,
    children,
}: {
    tone: Tone
    icon?: LucideIcon
    children: React.ReactNode
}) {
    return (
        <span
            className={cn(
                'inline-flex items-center gap-1.5 rounded-full px-2.5 py-1 text-xs font-medium whitespace-nowrap',
                TONES[tone]
            )}
        >
            {Icon && <Icon className="h-3.5 w-3.5" aria-hidden="true" />}
            {children}
        </span>
    )
}
