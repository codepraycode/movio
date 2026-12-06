import { Moon, Radio, Route, Timer, WifiOff, type LucideIcon } from 'lucide-react'
import type { DeviceCommand, TapTraceDevice } from '../../lib/api'
import { cn } from '../../lib/cn'
import { timeAgo } from '../../lib/format'
import { activeCheck, clockTime, describe } from './checks'

interface Doing {
    icon: LucideIcon
    title: string
    detail: string
    tone: 'busy' | 'quiet' | 'warning'
    progress?: number // 0-1, when the check has a fixed length
}

// What the unit is doing right now, in one sentence, from what we know: its last health
// report (mode, trip) and the commands we sent it. Health lags by up to a minute, so a
// check we started is trusted over the report that has not caught up yet.
function whatItIsDoing(
    device: TapTraceDevice,
    commands: DeviceCommand[] | null,
    now: number
): Doing {
    if (!device.online) {
        return {
            icon: WifiOff,
            title: 'Unreachable',
            detail: 'Commands are not saved for later: they are sent only to a unit that is online.',
            tone: 'warning',
        }
    }
    const run = activeCheck(commands)
    if (run) {
        const elapsed = now - new Date(run.created_at).getTime()
        if (run.status === 'sent') {
            return {
                icon: Timer,
                title: 'Waiting for the unit',
                detail: `${describe(run)} sent ${clockTime(elapsed)} ago. On 2G the answer can take a few seconds.`,
                tone: 'busy',
            }
        }
        const total = run.args ? run.args * 60_000 : null
        return {
            icon: Radio,
            title: `${describe(run)} is running`,
            detail: total
                ? `${clockTime(elapsed)} of ${clockTime(total)}, counted from when it was sent. Ends by itself, or press Stop.`
                : `Running for ${clockTime(elapsed)}. Ends by itself.`,
            tone: 'busy',
            progress: total ? Math.min(1, elapsed / total) : undefined,
        }
    }
    const mode = device.health?.mode
    if (mode && mode !== 'normal') {
        return {
            icon: Radio,
            title: `In ${mode.toUpperCase()} check mode`,
            detail: 'Started from somewhere else, for example the operator console. Stop ends it.',
            tone: 'busy',
        }
    }
    if (device.health?.trip === 1) {
        return {
            icon: Route,
            title: 'On a trip',
            detail: 'Boarding is live. Only Check status is allowed until the trip ends.',
            tone: 'quiet',
        }
    }
    return {
        icon: Moon,
        title: 'Idle, in normal service',
        detail: 'No trip and no check. Every check is available.',
        tone: 'quiet',
    }
}

// The answer to "what is this unit doing?", above the buttons, so nobody has to read the
// console to find out.
export function CheckState({
    device,
    commands,
    now,
}: {
    device: TapTraceDevice
    commands: DeviceCommand[] | null
    now: number
}) {
    const doing = whatItIsDoing(device, commands, now)
    const Icon = doing.icon
    const heard = device.health_at ?? device.last_seen

    return (
        <section
            aria-label="What the unit is doing"
            className="bg-surface-lowest border-outline-variant grid overflow-hidden rounded-2xl border sm:grid-cols-[minmax(0,15rem)_minmax(0,1fr)]"
        >
            <div className="border-outline-variant flex items-start gap-3 border-b px-4 py-3.5 sm:border-r sm:border-b-0">
                <span
                    className={cn(
                        'mt-1 inline-block size-2.5 shrink-0 rounded-full',
                        device.online ? 'bg-live' : 'bg-offline'
                    )}
                    aria-hidden="true"
                />
                <div className="min-w-0">
                    <p className="text-sm font-semibold">{device.online ? 'Online' : 'Offline'}</p>
                    <p className="text-on-surface-variant mt-0.5 text-xs leading-relaxed">
                        {!device.health_at
                            ? 'Never sent a health report'
                            : `Last report ${timeAgo(device.health_at, now)}`}
                        {heard && !device.online ? ` · heard ${timeAgo(heard, now)}` : ''}
                    </p>
                    {device.health_at && device.online && (
                        <p className="text-on-surface-variant text-xs">Reports every minute</p>
                    )}
                </div>
            </div>

            <div className="px-4 py-3.5">
                <div className="flex items-start gap-3">
                    <span
                        className={cn(
                            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full',
                            doing.tone === 'busy' &&
                                'bg-primary-container text-on-primary-container',
                            doing.tone === 'quiet' &&
                                'bg-surface-container text-on-surface-variant',
                            doing.tone === 'warning' &&
                                'bg-warning-container text-on-warning-container'
                        )}
                    >
                        <Icon className="size-4" aria-hidden="true" />
                    </span>
                    <div className="min-w-0 flex-1">
                        <p className="text-sm font-semibold">{doing.title}</p>
                        <p className="text-on-surface-variant mt-0.5 text-xs leading-relaxed">
                            {doing.detail}
                        </p>
                    </div>
                </div>
                {doing.progress !== undefined && (
                    <div
                        role="progressbar"
                        aria-label="How far through the check"
                        aria-valuemin={0}
                        aria-valuemax={100}
                        aria-valuenow={Math.round(doing.progress * 100)}
                        className="bg-surface-container mt-3 h-1.5 overflow-hidden rounded-full"
                    >
                        <div
                            className="bg-primary h-full rounded-full transition-[width] duration-1000 ease-linear"
                            style={{ width: `${doing.progress * 100}%` }}
                        />
                    </div>
                )}
            </div>
        </section>
    )
}
