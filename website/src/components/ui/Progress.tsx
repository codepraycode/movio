import { cn } from '@/lib/utils'

interface ProgressProps {
    /** 0–100 */
    value: number
    className?: string
}

export function Progress({ value, className }: ProgressProps) {
    return (
        <div
            className={cn('h-1.5 w-full overflow-hidden rounded-full bg-neutral-200', className)}
            role="progressbar"
            aria-valuenow={Math.round(value)}
            aria-valuemin={0}
            aria-valuemax={100}
        >
            <div
                className="bg-brand-600 h-full rounded-full transition-all duration-300 ease-out"
                style={{ width: `${Math.min(100, Math.max(0, value))}%` }}
            />
        </div>
    )
}
