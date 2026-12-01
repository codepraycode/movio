import { cn } from '../../lib/cn'

// Seats taken out of capacity: the figure plus a thin meter.
export function Occupancy({ count, capacity }: { count: number; capacity: number }) {
    const share = capacity > 0 ? Math.min(1, count / capacity) : 0
    const full = capacity > 0 && count >= capacity
    return (
        <div className="flex items-center gap-2.5">
            <div
                role="meter"
                aria-label="Seats taken"
                aria-valuenow={count}
                aria-valuemin={0}
                aria-valuemax={capacity}
                className="bg-surface-high h-1.5 w-20 overflow-hidden rounded-full"
            >
                <div
                    className={cn(
                        'h-full rounded-full transition-[width] duration-300',
                        full ? 'bg-delayed' : 'bg-primary'
                    )}
                    style={{ width: `${share * 100}%` }}
                />
            </div>
            {/* Keyed by the count, so a new tap visibly "ticks in". */}
            <span key={count} className="animate-enter font-mono text-[13px] tabular-nums">
                {count}/{capacity}
            </span>
        </div>
    )
}
