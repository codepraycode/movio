import type { DeviceCommand } from '../../lib/api'
import { cn } from '../../lib/cn'
import { StatusChip, type Tone } from '../ui/StatusChip'
import { RUN_LABEL, clockTime, describe, isActive } from './checks'
import { hms } from './console-log'

const TONE: Record<string, Tone> = {
    running: 'positive',
    done: 'positive',
    sent: 'neutral',
    queued: 'neutral',
    failed: 'error',
    expired: 'warning',
}

const SHOWN = 6

// The last few checks sent to this unit, newest first. Picking one narrows the console to
// that check's lines; picking it again shows everything.
export function CheckRuns({
    commands,
    selected,
    onSelect,
    now,
}: {
    commands: DeviceCommand[] | null // null = still loading
    selected: number | null
    onSelect: (run: number | null) => void
    now: number
}) {
    return (
        <section
            aria-label="Recent checks"
            className="bg-surface-lowest border-outline-variant overflow-hidden rounded-2xl border"
        >
            <h2 className="px-4 pt-4 pb-2 text-base font-semibold">Recent checks</h2>
            {commands === null ? (
                <p className="text-on-surface-variant px-4 pb-4 text-xs">Loading…</p>
            ) : commands.length === 0 ? (
                <p className="text-on-surface-variant px-4 pb-4 text-xs">
                    No check has been sent to this unit yet.
                </p>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {commands.slice(0, SHOWN).map((c) => {
                        const on = selected === c.command_id
                        const end = c.finished_at ? new Date(c.finished_at).getTime() : now
                        return (
                            <li key={c.command_id}>
                                <button
                                    type="button"
                                    aria-pressed={on}
                                    onClick={() => onSelect(on ? null : c.command_id)}
                                    title={
                                        on
                                            ? 'Show every check again'
                                            : 'Show only this check in the console'
                                    }
                                    className={cn(
                                        'flex w-full items-center gap-3 px-4 py-2.5 text-left transition-colors',
                                        on ? 'bg-primary-container/50' : 'hover:bg-surface-low'
                                    )}
                                >
                                    <span className="text-primary w-10 shrink-0 font-mono text-xs font-medium">
                                        #{c.command_id}
                                    </span>
                                    <span className="min-w-0 flex-1">
                                        <span className="block truncate text-sm font-medium">
                                            {describe(c)}
                                        </span>
                                        <span className="text-on-surface-variant block font-mono text-[11px]">
                                            {hms(new Date(c.created_at).getTime())}
                                            {' · '}
                                            {isActive(c) ? 'for ' : ''}
                                            {clockTime(end - new Date(c.created_at).getTime())}
                                        </span>
                                    </span>
                                    <StatusChip tone={TONE[c.status]}>
                                        {RUN_LABEL[c.status]}
                                    </StatusChip>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            )}
        </section>
    )
}
