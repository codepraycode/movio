import type { CheckName, CheckStatus, DeviceCommand } from '../../lib/api'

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

export const isActive = (c: DeviceCommand) =>
    c.status === 'queued' || c.status === 'sent' || c.status === 'running'

export function describe(c: DeviceCommand): string {
    return `${CHECK_LABEL[c.command]}${c.args ? ` (${c.args} min)` : ''}`
}
