import type { ReactNode } from 'react'
import { AlertTriangle, Info } from 'lucide-react'
import { cn } from '../../lib/cn'

// An inline message that stays until the situation changes (errors, warnings).
// For "that worked" feedback use the snackbar instead.
export function Banner({
    tone = 'error',
    children,
    className,
}: {
    tone?: 'error' | 'warning' | 'info'
    children: ReactNode
    className?: string
}) {
    const Icon = tone === 'info' ? Info : AlertTriangle
    return (
        <div
            role={tone === 'error' ? 'alert' : 'status'}
            className={cn(
                'flex items-start gap-2.5 rounded-xl px-4 py-3',
                tone === 'error' && 'bg-error-container text-on-error-container',
                tone === 'warning' && 'bg-warning-container text-on-warning-container',
                tone === 'info' && 'bg-secondary-container text-on-secondary-container',
                className
            )}
        >
            <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            <div className="min-w-0">{children}</div>
        </div>
    )
}
