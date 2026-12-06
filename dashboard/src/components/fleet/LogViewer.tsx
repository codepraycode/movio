import { useEffect, useRef, useState } from 'react'
import {
    ArrowDownToLine,
    Check,
    Copy,
    Download,
    Eraser,
    Radio,
    RefreshCw,
    Search,
    X,
} from 'lucide-react'
import { cn } from '../../lib/cn'
import { IconButton } from '../ui/Button'
import { Segmented } from '../ui/Segmented'
import {
    LEVEL_LABEL,
    dayLabel,
    dayStamp,
    formatLogText,
    hms,
    isAlert,
    splitStatus,
    type LogEntry,
    type LogTone,
} from './console-log'

type Filter = 'all' | 'key' | 'alerts'

// How much of the log the server keeps for one unit (commands.model.ts). Shown in the footer
// so nobody expects older lines to be here.
const SERVER_KEEPS = 500

// How a row looks, by tone. The word on the tag always says it too: never colour alone.
const TAG: Record<LogTone, string> = {
    error: 'bg-error-container text-on-error-container',
    warning: 'bg-warning-container text-on-warning-container',
    good: 'bg-primary-container text-on-primary-container',
    result: 'bg-primary text-on-primary',
    neutral: 'bg-surface-container text-on-surface-variant',
    muted: 'border border-outline-variant text-on-surface-variant',
}
const STRIPE: Record<LogTone, string> = {
    error: 'border-error',
    warning: 'border-warning',
    good: 'border-primary',
    result: 'border-primary',
    neutral: 'border-transparent',
    muted: 'border-transparent',
}
const ROW: Record<LogTone, string> = {
    error: 'bg-error-container/35',
    warning: 'bg-warning-container/35',
    good: '',
    result: 'bg-primary-container/30',
    neutral: '',
    muted: '',
}
const TEXT: Record<LogTone, string> = {
    error: 'text-on-error-container',
    warning: 'text-on-warning-container',
    good: 'text-on-surface',
    result: 'text-on-surface font-medium',
    neutral: 'text-on-surface',
    muted: 'text-on-surface-variant',
}

// A server-style log of what one unit said: time, which check, what kind of line, the line.
// Newest at the bottom. It follows the newest line until you scroll up to read, then waits
// for you ("N new lines" brings you back).
export function LogViewer({
    entries,
    deviceCode,
    runTitle,
    runFilter,
    onRunFilter,
    live,
    className,
}: {
    entries: LogEntry[] // the whole timeline, oldest first
    deviceCode: string
    runTitle: (run: number) => string // "GPS check (10 min)" for a command number
    runFilter: number | null // show only this check's lines
    onRunFilter: (run: number | null) => void
    live: boolean // the socket is up: lines arrive at once instead of every 5 s
    className?: string
}) {
    const [filter, setFilter] = useState<Filter>('all')
    const [query, setQuery] = useState('')
    // "Clear" only empties the view: the server still holds the lines. Anything at or before
    // this time stays hidden until "Show cleared".
    const [clearedAt, setClearedAt] = useState<number | null>(null)
    const [follow, setFollow] = useState(true)
    // How many rows there were when the reader scrolled away, to count what came after.
    const [anchor, setAnchor] = useState(0)
    const [copied, setCopied] = useState(false)
    const box = useRef<HTMLDivElement>(null)

    const needle = query.trim().toLowerCase()
    const afterClear = clearedAt === null ? entries : entries.filter((e) => e.at > clearedAt)
    const visible = afterClear.filter(
        (e) =>
            (runFilter === null || e.run === runFilter) &&
            (filter === 'all' || (filter === 'key' ? e.level !== 'sample' : isAlert(e))) &&
            (needle === '' || e.text.toLowerCase().includes(needle))
    )
    const hidden = entries.length - afterClear.length
    const unseen = follow ? 0 : Math.max(0, visible.length - anchor)
    const alertCount = afterClear.filter(isAlert).length

    // Keep the newest line in view while following. Only the log's own box moves: scrollIntoView
    // would drag the whole page along.
    useEffect(() => {
        const el = box.current
        if (follow && el) el.scrollTop = el.scrollHeight
    }, [follow, visible.length])

    function onScroll() {
        const el = box.current
        if (!el) return
        const atBottom = el.scrollHeight - el.scrollTop - el.clientHeight < 24
        if (atBottom !== follow) {
            setFollow(atBottom)
            if (!atBottom) setAnchor(visible.length)
        }
    }

    // Changing what is shown starts again from the newest line.
    function pick<T>(set: (v: T) => void) {
        return (value: T) => {
            set(value)
            setFollow(true)
        }
    }

    async function copy() {
        try {
            await navigator.clipboard.writeText(formatLogText(visible))
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
        } catch {
            // No clipboard permission: the download button still works.
        }
    }

    function download() {
        const blob = new Blob([formatLogText(visible) + '\n'], { type: 'text/plain' })
        const url = URL.createObjectURL(blob)
        const link = document.createElement('a')
        link.href = url
        link.download = `${deviceCode}-${dayStamp(Date.now())}.log`
        link.click()
        URL.revokeObjectURL(url)
    }

    const filtering = filter !== 'all' || needle !== '' || runFilter !== null

    return (
        <section
            aria-label={`Console of ${deviceCode}`}
            className={cn(
                'bg-surface-lowest border-outline-variant flex min-h-0 flex-col overflow-hidden rounded-2xl border',
                className
            )}
        >
            <div className="border-outline-variant space-y-2.5 border-b px-4 py-3">
                <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <h2 className="text-base font-semibold">Console</h2>
                    <span className="text-on-surface-variant font-mono text-xs">{deviceCode}</span>
                    <span
                        className="text-on-surface-variant ml-auto flex items-center gap-1.5 text-xs"
                        title={
                            live
                                ? 'Lines appear as the unit sends them. On 2G they can arrive a few seconds late.'
                                : 'The live connection is down: new lines are fetched every 5 seconds.'
                        }
                    >
                        {live ? (
                            <>
                                <Radio className="text-live h-3.5 w-3.5" aria-hidden="true" />
                                Live
                            </>
                        ) : (
                            <>
                                <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                                Every 5 s
                            </>
                        )}
                    </span>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                    <Segmented
                        label="Which lines to show"
                        value={filter}
                        onChange={pick(setFilter)}
                        options={[
                            { value: 'all', label: 'All' },
                            { value: 'key', label: 'Key events' },
                            { value: 'alerts', label: 'Alerts', count: alertCount },
                        ]}
                    />
                    <label className="relative ml-auto min-w-40 flex-1 sm:max-w-60">
                        <span className="sr-only">Search the console</span>
                        <Search
                            className="text-on-surface-variant pointer-events-none absolute top-1/2 left-3 h-3.5 w-3.5 -translate-y-1/2"
                            aria-hidden="true"
                        />
                        <input
                            type="search"
                            value={query}
                            onChange={(e) => {
                                setQuery(e.target.value)
                                setFollow(true)
                            }}
                            placeholder="Search lines"
                            className="field-input h-10 pl-9 text-sm lg:h-8"
                        />
                    </label>
                    <div className="flex items-center">
                        <IconButton
                            icon={copied ? Check : Copy}
                            label={copied ? 'Copied' : `Copy ${visible.length} shown lines`}
                            disabled={visible.length === 0}
                            onClick={copy}
                        />
                        <IconButton
                            icon={Download}
                            label="Download the shown lines as a .log file"
                            disabled={visible.length === 0}
                            onClick={download}
                        />
                        <IconButton
                            icon={Eraser}
                            label="Clear the screen (the server keeps the lines)"
                            disabled={afterClear.length === 0}
                            onClick={() => {
                                setClearedAt(entries.length ? entries[entries.length - 1].at : null)
                                setFollow(true)
                            }}
                        />
                    </div>
                </div>

                {runFilter !== null && (
                    <button
                        type="button"
                        onClick={() => onRunFilter(null)}
                        className="bg-primary-container text-on-primary-container inline-flex h-8 items-center gap-1.5 rounded-full pr-2.5 pl-3 text-xs font-medium"
                    >
                        Only #{runFilter} · {runTitle(runFilter)}
                        <X className="h-3.5 w-3.5" aria-hidden="true" />
                        <span className="sr-only">Show every check again</span>
                    </button>
                )}
            </div>

            <div className="relative min-h-0 flex-1">
                <div
                    ref={box}
                    onScroll={onScroll}
                    role="log"
                    aria-live="off"
                    aria-label={`Lines from ${deviceCode}`}
                    tabIndex={0}
                    className="absolute inset-0 overflow-y-auto overscroll-contain py-1 font-mono text-xs leading-relaxed"
                >
                    {visible.length === 0 ? (
                        <p className="text-on-surface-variant px-4 py-6 font-sans text-sm">
                            {entries.length === 0
                                ? 'Nothing yet. Start a check and what the unit says appears here, line by line.'
                                : filtering
                                  ? 'No line matches these filters.'
                                  : 'Cleared. New lines appear here.'}
                        </p>
                    ) : (
                        visible.map((e, i) => (
                            <Row
                                key={e.key}
                                entry={e}
                                newDay={i === 0 || dayStamp(visible[i - 1].at) !== dayStamp(e.at)}
                                runTitle={runTitle}
                                onRunFilter={onRunFilter}
                            />
                        ))
                    )}
                </div>

                {!follow && (
                    <button
                        type="button"
                        onClick={() => setFollow(true)}
                        className="bg-primary text-on-primary shadow-float hover:bg-primary-hover absolute right-4 bottom-3 inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 font-sans text-[13px] font-medium"
                    >
                        <ArrowDownToLine className="h-4 w-4" aria-hidden="true" />
                        {unseen > 0 ? `${unseen} new ${unseen === 1 ? 'line' : 'lines'}` : 'Latest'}
                    </button>
                )}
            </div>

            <div className="border-outline-variant text-on-surface-variant flex flex-wrap items-center gap-x-4 gap-y-1 border-t px-4 py-2 text-xs">
                <span>
                    {filtering
                        ? `${visible.length} of ${afterClear.length} lines`
                        : `${visible.length} ${visible.length === 1 ? 'line' : 'lines'}`}
                </span>
                {hidden > 0 && (
                    <button
                        type="button"
                        onClick={() => {
                            setClearedAt(null)
                            setFollow(true)
                        }}
                        className="text-primary font-medium hover:underline"
                    >
                        Show {hidden} cleared
                    </button>
                )}
                <span className="ml-auto">
                    Times are yours. The server keeps the last {SERVER_KEEPS}.
                </span>
            </div>
        </section>
    )
}

function Row({
    entry: e,
    newDay,
    runTitle,
    onRunFilter,
}: {
    entry: LogEntry
    newDay: boolean
    runTitle: (run: number) => string
    onRunFilter: (run: number | null) => void
}) {
    const parts = e.level === 'status' ? splitStatus(e.text) : null
    return (
        <>
            {newDay && (
                <div className="text-on-surface-variant bg-surface-low sticky top-0 z-10 px-4 py-1 font-sans text-[11px] font-medium tracking-wide uppercase">
                    {dayLabel(e.at)}
                </div>
            )}
            {/* Phones: the three small columns sit on one line above the text. From `sm` up
                they become fixed columns, so times, checks and tags line up down the page. */}
            <div
                className={cn(
                    'hover:bg-surface-low flex flex-wrap items-baseline gap-x-2.5 border-l-2 px-3 py-1 sm:grid sm:grid-cols-[4.25rem_3.5rem_4.5rem_minmax(0,1fr)] sm:gap-x-3',
                    STRIPE[e.tone],
                    ROW[e.tone]
                )}
            >
                <time
                    dateTime={new Date(e.at).toISOString()}
                    title={new Date(e.at).toLocaleString()}
                    className="text-on-surface-variant tabular-nums"
                >
                    {hms(e.at)}
                </time>
                {e.run === null ? (
                    <span className="text-on-surface-variant" title="The unit said this on its own">
                        —
                    </span>
                ) : (
                    <button
                        type="button"
                        onClick={() => onRunFilter(e.run)}
                        title={`${runTitle(e.run)}: show only this check`}
                        className="text-primary justify-self-start font-medium hover:underline"
                    >
                        #{e.run}
                    </button>
                )}
                <span
                    className={cn(
                        'justify-self-start rounded px-1.5 text-center text-[10.5px] leading-5 font-semibold tracking-wide',
                        TAG[e.tone]
                    )}
                >
                    {LEVEL_LABEL[e.level]}
                </span>
                <span
                    className={cn(
                        'basis-full whitespace-pre-wrap [overflow-wrap:anywhere] sm:basis-auto',
                        TEXT[e.tone],
                        e.kind === 'event' && 'italic'
                    )}
                >
                    {parts ? (
                        <span className="flex flex-wrap gap-1">
                            {parts.map((p) => (
                                <span
                                    key={p.text}
                                    className={cn(
                                        'rounded px-1.5',
                                        p.fault
                                            ? 'bg-warning-container text-on-warning-container font-medium'
                                            : 'bg-surface-container'
                                    )}
                                    title={p.fault ? 'Not what a healthy unit shows' : undefined}
                                >
                                    {p.text}
                                </span>
                            ))}
                        </span>
                    ) : (
                        e.text
                    )}
                </span>
            </div>
        </>
    )
}
