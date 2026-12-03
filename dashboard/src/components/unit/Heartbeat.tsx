import { cn } from '../../lib/cn'
import { timeAgo } from '../../lib/format'

// A unit sends a health report about every minute (contract, CLAUDE.md §9.2). This bar fills
// over those 60 seconds and starts again when a report arrives, so an admin sees the unit
// is alive without reading a timestamp. Late = more than 90 s; the backend calls a unit
// offline after 3 minutes without hearing from it.
export const REPORT_EVERY_S = 60
export const REPORT_LATE_AFTER_S = 90

export function Heartbeat({ healthAt, now }: { healthAt: string; now: number }) {
    const age = Math.max(0, (now - Date.parse(healthAt)) / 1000)
    const late = age > REPORT_LATE_AFTER_S
    return (
        <div>
            <div className="flex items-baseline justify-between gap-3 text-xs">
                <span className="text-on-surface-variant">Last report</span>
                <span className={cn('font-medium', late && 'text-warning')}>
                    {timeAgo(healthAt, now)}
                </span>
            </div>
            <div
                className="bg-surface-container mt-1.5 h-1.5 overflow-hidden rounded-full"
                role="progressbar"
                aria-label="Time since the last health report"
                aria-valuemin={0}
                aria-valuemax={REPORT_EVERY_S}
                aria-valuenow={Math.min(Math.round(age), REPORT_EVERY_S)}
            >
                <div
                    className={cn(
                        'h-full rounded-full transition-[width] duration-1000 ease-linear',
                        late ? 'bg-warning' : 'bg-primary'
                    )}
                    style={{ width: `${Math.min(age / REPORT_EVERY_S, 1) * 100}%` }}
                />
            </div>
            <p className="text-on-surface-variant mt-1.5 text-[11px]">
                {late ? 'A report is late' : `A report is due about every ${REPORT_EVERY_S} s`}
            </p>
        </div>
    )
}
