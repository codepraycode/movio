import type { CheckName, CheckStatus, DeviceCommand, TapTraceDevice } from '../../lib/api'

export const CHECK_LABEL: Record<CheckName, string> = {
    status: 'Status check',
    gps: 'GPS check',
    nfc: 'NFC check',
    test: 'Lights and sound test',
    retune: 'NFC retune',
    stop: 'Stop',
    restart: 'Restart',
}

// The checks that put the reader in a maintenance mode: one at a time, never during a trip.
export const DIAGNOSTICS: CheckName[] = ['gps', 'nfc', 'test', 'retune']

export const STATUS_LABEL: Record<CheckStatus, string> = {
    queued: 'Queued',
    sent: 'Sent, waiting for the unit',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    expired: 'No answer',
}

// The same states in one or two words, for lists and chips.
export const RUN_LABEL: Record<CheckStatus, string> = {
    queued: 'Queued',
    sent: 'Sent',
    running: 'Running',
    done: 'Done',
    failed: 'Failed',
    expired: 'No answer',
}

export const isActive = (c: DeviceCommand) =>
    c.status === 'queued' || c.status === 'sent' || c.status === 'running'

// The check that is running or waiting for the unit's first answer, if any. The list is
// newest first, so this is the latest one.
export const activeCheck = (commands: DeviceCommand[] | null | undefined) =>
    commands?.find((c) => isActive(c) && c.command !== 'stop' && c.command !== 'restart') ?? null

// m:ss, for how long a check has been running.
export const clockTime = (ms: number) => {
    const s = Math.max(0, Math.round(ms / 1000))
    return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`
}

export function describe(c: DeviceCommand): string {
    return `${CHECK_LABEL[c.command]}${c.args ? ` (${c.args} min)` : ''}`
}

// A check the screen recommends for a problem it has noticed.
export interface CheckSuggestion {
    command: CheckName
    minutes?: number // gps / nfc only
}

export function suggestionLabel({ command, minutes }: CheckSuggestion): string {
    switch (command) {
        case 'status':
            return 'Check status'
        case 'gps':
            return `GPS check · ${minutes ?? 5} min`
        case 'nfc':
            return `NFC check · ${minutes ?? 5} min`
        case 'retune':
            return 'Retune NFC'
        case 'test':
            return 'Test lights and sound'
        case 'stop':
            return 'Stop the check'
        case 'restart':
            return 'Restart'
    }
}

// Why a check cannot be sent to this unit right now, or null if it can. This is what the
// screen can know from the unit's last report; the server still has the final say (for
// example, it refuses a second diagnostic while one is active).
export function checkBlockedReason(
    device: TapTraceDevice,
    command: CheckName,
    commands?: DeviceCommand[] | null // the unit's recent commands, if known
): string | null {
    if (!device.online) return 'The unit is not reachable'
    if (!device.health_at) return 'This unit runs firmware 11, which does not listen for commands'
    if (DIAGNOSTICS.includes(command)) {
        if (device.health?.trip === 1) return 'Checks can only run between trips'
        if (device.health?.mode && device.health.mode !== 'normal')
            return 'A check is already running: stop it first'
        const active = commands?.find((c) => isActive(c) && DIAGNOSTICS.includes(c.command))
        if (active) return `${describe(active)} is running: stop it first`
    }
    return null
}
