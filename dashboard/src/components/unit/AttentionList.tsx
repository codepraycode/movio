import { AlertOctagon, AlertTriangle, Info, Lightbulb } from 'lucide-react'
import type { DeviceCommand, TapTraceDevice } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { checkBlockedReason, suggestionLabel, type CheckSuggestion } from '../fleet/checks'
import type { Issue } from './unit-issues'

const STYLE = {
    error: { box: 'bg-error-container text-on-error-container', icon: AlertOctagon },
    warning: { box: 'bg-warning-container text-on-warning-container', icon: AlertTriangle },
    info: { box: 'bg-secondary-container text-on-secondary-container', icon: Info },
} as const

const keyOf = (s: CheckSuggestion) => `${s.command}${s.minutes ?? ''}`

// What needs attention on this unit, each with the checks that would help. A suggested
// check is a button when the unit can take it now; a check that has to wait for the end
// of a trip is named as a hint instead, so the admin knows what to do next. Nothing to
// report shows nothing: the chips above already say the unit is online.
export function AttentionList({
    issues,
    device,
    commands,
    runningKey,
    onRun,
}: {
    issues: Issue[]
    device: TapTraceDevice
    commands: DeviceCommand[] | null // so a check that is already running is not offered again
    runningKey: string | null // the suggestion being sent right now
    onRun: (suggestion: CheckSuggestion) => void
}) {
    if (issues.length === 0) return null
    return (
        <ul className="space-y-2" aria-label="Needs attention">
            {issues.map(({ id, tone, title, detail, suggest = [] }) => {
                const { box, icon: Icon } = STYLE[tone]
                const runnable = suggest.filter(
                    (s) => !checkBlockedReason(device, s.command, commands)
                )
                // Only "between trips" is worth explaining; offline or old firmware already
                // has its own message above.
                const later = suggest.filter(
                    (s) =>
                        checkBlockedReason(device, s.command) ===
                        'Checks can only run between trips'
                )
                return (
                    <li
                        key={id}
                        className={cn('flex items-start gap-2.5 rounded-xl px-4 py-3', box)}
                    >
                        <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                        <div className="min-w-0 flex-1">
                            <p className="text-sm font-medium">{title}</p>
                            {detail && <p className="mt-0.5 text-xs leading-relaxed">{detail}</p>}
                            {runnable.length > 0 && (
                                <div className="mt-2.5 flex flex-wrap items-center gap-2">
                                    <span className="flex items-center gap-1 text-xs font-medium">
                                        <Lightbulb className="h-3.5 w-3.5" aria-hidden="true" />
                                        Suggested
                                    </span>
                                    {runnable.map((s) => (
                                        <Button
                                            key={keyOf(s)}
                                            size="sm"
                                            variant="outlined"
                                            className="bg-surface-lowest"
                                            loading={runningKey === keyOf(s)}
                                            disabled={runningKey !== null}
                                            onClick={() => onRun(s)}
                                        >
                                            {suggestionLabel(s)}
                                        </Button>
                                    ))}
                                </div>
                            )}
                            {later.length > 0 && (
                                <p className="mt-2 text-xs">
                                    After the trip:{' '}
                                    <span className="font-medium">
                                        {later.map(suggestionLabel).join(', ')}
                                    </span>
                                </p>
                            )}
                        </div>
                    </li>
                )
            })}
        </ul>
    )
}
