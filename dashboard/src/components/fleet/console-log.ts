import type { DeviceCommand, DiagLine } from '../../lib/api'
import { describe } from './checks'

// How a unit's console lines are understood and put in order. Pure functions, no React:
// the viewer only draws what this file decides.
//
// The wording of the unit's lines is fixed by the firmware (src/stages/fw12_reader:
// maintenance.cpp, watch.cpp, nfc.cpp). The patterns below are copied from there: when a
// firmware string changes, change it here too. A line nobody recognises is shown as plain
// INFO, so a new firmware string never hides anything.

export type LogLevel =
    | 'alarm' // "!!! ..." the unit's fault watch (power dipped, part restarted)
    | 'error' // a refused or failed command
    | 'warn' // worth a look, not a fault
    | 'result' // a check's summary
    | 'ok' // something recovered or was found (fix, data back)
    | 'info'
    | 'sample' // the periodic "in view 7, used 0 ..." readings
    | 'status' // the one-line status report
    | 'run' // a check starting or ending

// What colour a row gets. Level says what a line IS, tone says how it looks.
export type LogTone = 'error' | 'warning' | 'good' | 'result' | 'neutral' | 'muted'

export const LEVEL_LABEL: Record<LogLevel, string> = {
    alarm: 'ALARM',
    error: 'ERROR',
    warn: 'WARN',
    result: 'RESULT',
    ok: 'OK',
    info: 'INFO',
    sample: 'SAMPLE',
    status: 'STATUS',
    run: 'RUN',
}

const LEVEL_TONE: Record<LogLevel, LogTone> = {
    alarm: 'error',
    error: 'error',
    warn: 'warning',
    result: 'result',
    ok: 'good',
    info: 'neutral',
    sample: 'muted',
    status: 'neutral',
    run: 'neutral',
}

export interface LogEntry {
    key: string
    at: number // when the server got it (ms)
    run: number | null // the command it belongs to; null = the unit said it on its own
    kind: 'line' | 'event' // event = made here from a command's state, not sent by the unit
    level: LogLevel
    tone: LogTone
    text: string
    // Sort tie-break for entries with the same time: sent, then what the unit said, then ended.
    order: number
    seq: number // diag_id for lines, 0 for events
}

export function classifyLine(raw: string): { level: LogLevel; text: string } {
    const text = raw.trim()
    if (/^!!!/.test(text)) return { level: 'alarm', text: text.replace(/^!!!\s*/, '') }
    // "err ..." from the unit itself, and "gps failed: why" as the backend words a refusal.
    if (/^err\b/.test(text)) return { level: 'error', text: text.replace(/^err\s*/, '') }
    if (/^[a-z]+ failed(?::|$)/.test(text)) return { level: 'error', text }
    if (/^RESULT\b/.test(text)) return { level: 'result', text: text.replace(/^RESULT\s*/, '') }
    if (/^FIX\b/.test(text) || /^(GPS data back|PN532 answering again)/.test(text))
        return { level: 'ok', text }
    if (/^back online after\b/.test(text)) return { level: 'warn', text }
    if (/^(GPS|NFC) check for \d+ min\b/.test(text) || /^reading cards for\b/.test(text))
        return { level: 'run', text }
    if (/check ended: /.test(text)) return { level: 'run', text }
    if (/^fw \d.*, /.test(text)) return { level: 'status', text }
    if (/^(in view \d|last 10 s:)/.test(text)) return { level: 'sample', text }
    return { level: 'info', text }
}

const ENTRY_ORDER = { sent: 0, line: 1, ended: 2 } as const

// Everything that happened on this unit, oldest first: what the unit said, plus a "sent" and an
// "ended" row for each command we know. The backend keeps a command's progress as its status,
// not as console lines (the unit's "ok" and "done" are not stored), so without these rows a
// check would have no visible start or end.
export function buildTimeline(lines: DiagLine[], commands: DeviceCommand[] | null): LogEntry[] {
    const entries: LogEntry[] = lines.map((l) => {
        const { level, text } = classifyLine(l.line)
        return {
            key: `l${l.diag_id}`,
            at: new Date(l.received_at).getTime(),
            run: l.command_id,
            kind: 'line',
            level,
            tone: LEVEL_TONE[level],
            text,
            order: ENTRY_ORDER.line,
            seq: l.diag_id,
        }
    })

    for (const c of commands ?? []) {
        entries.push({
            key: `s${c.command_id}`,
            at: new Date(c.created_at).getTime(),
            run: c.command_id,
            kind: 'event',
            level: 'run',
            tone: 'neutral',
            text: `${describe(c)} sent to the unit`,
            order: ENTRY_ORDER.sent,
            seq: 0,
        })
        if (
            c.finished_at &&
            (c.status === 'done' || c.status === 'failed' || c.status === 'expired')
        ) {
            const ended =
                c.status === 'done'
                    ? { text: `${describe(c)} finished`, tone: 'good' as const }
                    : c.status === 'failed'
                      ? { text: `${describe(c)} failed`, tone: 'error' as const }
                      : {
                            text: `${describe(c)}: no answer from the unit`,
                            tone: 'warning' as const,
                        }
            entries.push({
                key: `e${c.command_id}`,
                at: new Date(c.finished_at).getTime(),
                run: c.command_id,
                kind: 'event',
                level: 'run',
                tone: ended.tone,
                text: ended.text,
                order: ENTRY_ORDER.ended,
                seq: 0,
            })
        }
    }

    return entries.sort((a, b) => a.at - b.at || a.order - b.order || a.seq - b.seq)
}

// Rows that deserve a second look: the filter "Alerts".
export const isAlert = (e: LogEntry) => e.tone === 'error' || e.tone === 'warning'

// ---------------------------------------------------------------- the status line

export interface StatusPart {
    text: string
    fault: boolean
}

// "fw 12.1, up 5321 s, registered ready, trip no, queue 0, ..." split into its parts, so a
// fault stands out instead of hiding in a 300-character line. Null = not a status line.
export function splitStatus(text: string): StatusPart[] | null {
    if (!/^fw \d/.test(text)) return null
    const parts = text.split(/,\s+/)
    if (parts.length < 4) return null
    return parts.map((part) => ({ text: part, fault: isStatusFault(part) }))
}

// A count that should be 0 on a healthy unit, or a state that stops it working.
// Connection drops are left out on purpose: on 2G they happen and recover.
function isStatusFault(part: string): boolean {
    const count =
        /^(?:GPS restarts|GPS data losses|modem restarts|PN532 restarts|brownouts|lines dropped|records dropped) (\d+)$/.exec(
            part
        )
    if (count) return Number(count[1]) > 0
    if (/^nfc 0 checks per 10 s$/.test(part)) return true // the card reader is stuck
    if (/^(waiting|removed)$/.test(part) || part === 'registered not ready') return true
    return /^last restart .*brownout/i.test(part)
}

// ---------------------------------------------------------------- plain text

const pad = (n: number) => String(n).padStart(2, '0')

// 14:03:07, in the browser's time zone. Fixed width so columns line up.
export function hms(at: number): string {
    const d = new Date(at)
    return `${pad(d.getHours())}:${pad(d.getMinutes())}:${pad(d.getSeconds())}`
}

export function dayStamp(at: number): string {
    const d = new Date(at)
    return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`
}

export function dayLabel(at: number): string {
    return new Date(at).toLocaleDateString([], {
        weekday: 'short',
        day: 'numeric',
        month: 'short',
        year: 'numeric',
    })
}

// The log as a text file would hold it: one line each, ready to paste into a chat or a report.
export function formatLogText(entries: LogEntry[]): string {
    return entries
        .map((e) => {
            const run = e.run === null ? '--' : `#${e.run}`
            return `${dayStamp(e.at)} ${hms(e.at)}  ${run.padEnd(6)} ${LEVEL_LABEL[e.level].padEnd(6)}  ${e.text}`
        })
        .join('\n')
}
