import { useState } from 'react'
import {
    Activity,
    Ban,
    Lightbulb,
    Nfc,
    Play,
    Power,
    RotateCw,
    Satellite,
    Square,
    type LucideIcon,
} from 'lucide-react'
import type { CheckName, DeviceCommand, TapTraceDevice } from '../../lib/api'
import { cn } from '../../lib/cn'
import { Button } from '../ui/Button'
import { StatusChip } from '../ui/StatusChip'
import { checkBlockedReason, type CheckSuggestion } from './checks'

interface Item {
    command: CheckName
    title: string
    what: string
    icon: LucideIcon
    minutes?: boolean // gps and nfc run for a chosen time
}

// What each button does, in words an operator can act on. The longer version, with the console
// lines to expect, is the checks guide (pages/ChecksGuide.tsx).
const GROUPS: { title: string; note: string; items: Item[] }[] = [
    {
        title: 'Look',
        note: 'Any time, also during a trip',
        items: [
            {
                command: 'status',
                title: 'Check status',
                what: 'One line with everything the unit knows about itself: signal, GPS, queue, faults.',
                icon: Activity,
            },
        ],
    },
    {
        title: 'Diagnose',
        note: 'Between trips only, one at a time',
        items: [
            {
                command: 'gps',
                title: 'GPS check',
                what: 'Satellites in view and used, accuracy, fix time and power faults. Box under open sky, lid closed.',
                icon: Satellite,
                minutes: true,
            },
            {
                command: 'nfc',
                title: 'NFC check',
                what: 'Each card’s arrival and departure and how steadily it is read. Finds the best tap spot.',
                icon: Nfc,
                minutes: true,
            },
            {
                command: 'retune',
                title: 'Retune NFC',
                what: 'Re-measures the fastest card-reader settings that work. Keep cards away, takes about a second.',
                icon: RotateCw,
            },
            {
                command: 'test',
                title: 'Lights and sound',
                what: 'Every light and every sound once, one per second, for someone at the box to confirm.',
                icon: Lightbulb,
            },
        ],
    },
    {
        title: 'Control',
        note: 'Changes what the unit is doing',
        items: [
            {
                command: 'stop',
                title: 'Stop',
                what: 'Ends the running check; the lights go back to normal. With nothing running it does nothing.',
                icon: Square,
            },
            {
                command: 'restart',
                title: 'Restart',
                what: 'Sends what it still holds, then switches itself off and on. Unreachable for about a minute.',
                icon: Power,
            },
        ],
    },
]

// The checks, grouped by what they are for. A button that is off says why right under its
// description (a tooltip is invisible on a phone).
export function CheckControls({
    device,
    commands,
    suggested,
    unavailable,
    busy,
    checkRunning,
    onRun,
    onRestart,
}: {
    device: TapTraceDevice
    commands: DeviceCommand[] | null
    suggested: CheckSuggestion[]
    // Offline or old firmware: the page says so once above, so the rows only switch off.
    unavailable: boolean
    busy: string | null // the check being sent right now
    checkRunning: boolean // something is running, so Stop matters
    onRun: (command: CheckName, minutes?: number) => void
    onRestart: () => void
}) {
    // 5 minutes unless the screen suggested 10.
    const [minutes, setMinutes] = useState<Record<string, number>>(() => ({
        gps: suggested.find((s) => s.command === 'gps')?.minutes ?? 5,
        nfc: suggested.find((s) => s.command === 'nfc')?.minutes ?? 5,
    }))

    return (
        <section
            aria-label="Run a check"
            className="bg-surface-lowest border-outline-variant overflow-hidden rounded-2xl border"
        >
            <h2 className="px-4 pt-4 pb-1 text-base font-semibold">Run a check</h2>
            {GROUPS.map((group) => (
                <div key={group.title}>
                    <div className="bg-surface-low text-on-surface-variant mt-2 flex flex-wrap items-baseline justify-between gap-x-3 px-4 py-1.5 text-[11px] font-medium tracking-wide uppercase">
                        <h3>{group.title}</h3>
                        <span className="tracking-normal normal-case">{group.note}</span>
                    </div>
                    <ul className="divide-outline-variant divide-y">
                        {group.items.map((item) => {
                            const { command, icon: Icon } = item
                            const chosen = item.minutes ? minutes[command] : undefined
                            const reason = unavailable
                                ? null
                                : checkBlockedReason(device, command, commands)
                            const recommended = suggested.some(
                                (s) =>
                                    s.command === command &&
                                    (!item.minutes || (s.minutes ?? 5) === chosen)
                            )
                            const sending = busy === `${command}${chosen ?? ''}`
                            const off = unavailable || !!reason || busy !== null
                            const danger = command === 'restart'
                            const plain = !danger && command !== 'stop' // "Run <title>"
                            const label = !plain
                                ? item.title
                                : chosen
                                  ? `Run ${item.title}, ${chosen} minutes`
                                  : `Run ${item.title}`
                            return (
                                <li
                                    key={command}
                                    className={cn(
                                        'flex items-start gap-3 px-4 py-3',
                                        recommended && 'bg-primary-container/40'
                                    )}
                                >
                                    <span
                                        className={cn(
                                            'mt-0.5 grid size-8 shrink-0 place-items-center rounded-full',
                                            danger
                                                ? 'bg-error-container text-on-error-container'
                                                : 'bg-secondary-container text-on-secondary-container'
                                        )}
                                    >
                                        <Icon className="size-4" aria-hidden="true" />
                                    </span>
                                    <div className="min-w-0 flex-1">
                                        <div className="flex flex-wrap items-center gap-x-2 gap-y-1">
                                            <h4 className="text-sm font-medium">{item.title}</h4>
                                            {recommended && (
                                                <StatusChip tone="positive" icon={Lightbulb}>
                                                    Suggested
                                                </StatusChip>
                                            )}
                                        </div>
                                        <p className="text-on-surface-variant mt-0.5 text-xs leading-relaxed">
                                            {item.what}
                                        </p>
                                        {item.minutes && (
                                            <div
                                                role="group"
                                                aria-label={`How long the ${item.title} runs`}
                                                className="mt-2 inline-flex rounded-full border border-outline-variant p-0.5"
                                            >
                                                {[5, 10].map((m) => (
                                                    <button
                                                        key={m}
                                                        type="button"
                                                        aria-pressed={chosen === m}
                                                        onClick={() =>
                                                            setMinutes((old) => ({
                                                                ...old,
                                                                [command]: m,
                                                            }))
                                                        }
                                                        className={cn(
                                                            'h-8 rounded-full px-3 text-xs font-medium transition-colors lg:h-6',
                                                            chosen === m
                                                                ? 'bg-primary-container text-on-primary-container'
                                                                : 'text-on-surface-variant hover:bg-surface-low'
                                                        )}
                                                    >
                                                        {m} min
                                                    </button>
                                                ))}
                                            </div>
                                        )}
                                        {reason && (
                                            <p className="text-warning mt-2 flex items-start gap-1.5 text-xs font-medium">
                                                <Ban
                                                    className="mt-0.5 size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                {reason}
                                            </p>
                                        )}
                                        {command === 'restart' && device.health?.trip === 1 && (
                                            <p className="text-warning mt-2 flex items-start gap-1.5 text-xs font-medium">
                                                <Ban
                                                    className="mt-0.5 size-3.5 shrink-0"
                                                    aria-hidden="true"
                                                />
                                                A trip is running: a restart may interrupt it.
                                            </p>
                                        )}
                                    </div>
                                    <Button
                                        size="sm"
                                        variant={
                                            danger
                                                ? 'dangerText'
                                                : command === 'stop'
                                                  ? checkRunning
                                                      ? 'filled'
                                                      : 'outlined'
                                                  : 'tonal'
                                        }
                                        icon={danger ? Power : command === 'stop' ? Square : Play}
                                        loading={sending}
                                        disabled={off}
                                        aria-label={label}
                                        onClick={() =>
                                            danger ? onRestart() : onRun(command, chosen)
                                        }
                                    >
                                        {plain ? 'Run' : item.title}
                                    </Button>
                                </li>
                            )
                        })}
                    </ul>
                </div>
            ))}
        </section>
    )
}
