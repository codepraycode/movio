import { useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { Activity, BookOpen, Lightbulb, Nfc, Power, RotateCw, Satellite, Square } from 'lucide-react'
import { sendDeviceCommand, type CheckName, type TapTraceDevice } from '../../lib/api'
import type { useDeviceConsole } from '../../hooks/useDeviceConsole'
import { useSnackbar } from '../../hooks/useSnackbar'
import { formatDateTime } from '../../lib/format'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { StatusChip, type Tone } from '../ui/StatusChip'
import { STATUS_LABEL, checkBlockedReason, describe, type CheckSuggestion } from './checks'

const TONE: Record<string, Tone> = {
    running: 'positive',
    done: 'positive',
    sent: 'neutral',
    queued: 'neutral',
    failed: 'error',
    expired: 'warning',
}

const clock = (iso: string) =>
    new Date(iso).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' })

// Remote checks for one registered unit: buttons that ask it to do something, the state of
// the last few asks, and a live console of what it says back. Nothing is queued: a command
// goes only to a unit that is online, and the backend refuses it otherwise.
export function UnitChecks({
    device,
    console: unitConsole,
    suggested = [],
}: {
    device: TapTraceDevice
    // The unit's commands and console lines, loaded by the page so that it and this tab agree.
    console: ReturnType<typeof useDeviceConsole>
    // Checks the screen recommends right now; their buttons are marked.
    suggested?: CheckSuggestion[]
}) {
    const { commands, error, lines, refresh } = unitConsole
    const showSnackbar = useSnackbar()
    const [busy, setBusy] = useState<string | null>(null)
    const [confirmRestart, setConfirmRestart] = useState(false)
    const end = useRef<HTMLDivElement>(null)

    useEffect(() => {
        end.current?.scrollIntoView({ block: 'nearest' })
    }, [lines.length])

    // Firmware 11 never sends health and never listens for commands: say so instead of
    // letting every button run into "no answer".
    const understandsCommands = !!device.health_at
    const unavailable = !device.online ? 'offline' : !understandsCommands ? 'old' : null

    async function run(command: CheckName, minutes?: number) {
        const key = `${command}${minutes ?? ''}`
        setBusy(key)
        try {
            await sendDeviceCommand(device.device_id, command, minutes)
            refresh()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not send that.', 'error')
        } finally {
            setBusy(null)
        }
    }

    // Why a button is off, shown as its tooltip.
    function whyOff(command: CheckName): string | undefined {
        return checkBlockedReason(device, command, commands) ?? undefined
    }

    const button = (command: CheckName, label: string, icon: typeof Activity, minutes?: number) => {
        const key = `${command}${minutes ?? ''}`
        const recommended = suggested.some(
            (x) => x.command === command && (x.minutes ?? undefined) === (minutes ?? undefined)
        )
        return (
            <Button
                key={key}
                size="sm"
                variant="tonal"
                icon={icon}
                loading={busy === key}
                disabled={!!whyOff(command) || busy !== null}
                title={
                    whyOff(command) ??
                    (recommended ? 'Suggested for what this unit shows' : undefined)
                }
                className={recommended ? 'ring-primary ring-2' : undefined}
                onClick={() => run(command, minutes)}
            >
                {label}
            </Button>
        )
    }

    return (
        <div className="space-y-3">
            {unavailable === 'offline' && (
                <p className="bg-warning-container text-on-warning-container rounded-xl px-4 py-3 text-xs">
                    This unit is offline, so commands can&apos;t reach it. They are not saved for
                    later.
                </p>
            )}
            {unavailable === 'old' && (
                <p className="bg-surface-container text-on-surface-variant rounded-xl px-4 py-3 text-xs">
                    This unit has never sent a health report, so it runs firmware 11, which
                    doesn&apos;t listen for commands. Firmware 12 does.
                </p>
            )}

            <div className="flex flex-wrap items-center gap-2">
                {button('status', 'Check status', Activity)}
                {button('gps', 'GPS check · 5 min', Satellite, 5)}
                {button('gps', 'GPS check · 10 min', Satellite, 10)}
                {button('nfc', 'NFC check · 5 min', Nfc, 5)}
                {button('nfc', 'NFC check · 10 min', Nfc, 10)}
                {button('retune', 'Retune NFC', RotateCw)}
                {button('test', 'Test lights and sound', Lightbulb)}
                {button('stop', 'Stop', Square)}
                <Button
                    size="sm"
                    variant="dangerText"
                    icon={Power}
                    disabled={!!unavailable || busy !== null}
                    title={unavailable ? 'The unit is not reachable' : undefined}
                    onClick={() => setConfirmRestart(true)}
                >
                    Restart
                </Button>
                {/* New tab: the guide is read while a check runs, without losing this console. */}
                <Link
                    to="/fleet/checks-guide"
                    target="_blank"
                    className="text-primary ml-auto inline-flex items-center gap-1 text-xs font-medium hover:underline"
                >
                    <BookOpen className="size-3.5" /> What each check does
                </Link>
            </div>

            {error && <p className="text-error text-xs">{error}</p>}
            {commands && commands.length > 0 && (
                <ul className="flex flex-wrap gap-x-5 gap-y-1 text-xs">
                    {commands.slice(0, 4).map((c) => (
                        <li key={c.command_id} className="flex items-center gap-1.5">
                            <span
                                className="text-on-surface-variant"
                                title={formatDateTime(c.created_at)}
                            >
                                #{c.command_id} {describe(c)}
                            </span>
                            <StatusChip tone={TONE[c.status]}>{STATUS_LABEL[c.status]}</StatusChip>
                        </li>
                    ))}
                </ul>
            )}

            <div
                className="bg-surface-container max-h-56 min-h-16 overflow-y-auto rounded-xl px-4 py-3 font-mono text-xs leading-relaxed"
                role="log"
                aria-label={`Lines from ${device.device_code}`}
            >
                {lines.length === 0 ? (
                    <p className="text-on-surface-variant">
                        Nothing yet. What the unit says to a check appears here.
                    </p>
                ) : (
                    lines.map((l) => (
                        <p key={l.diag_id}>
                            <span className="text-on-surface-variant">{clock(l.received_at)}</span>{' '}
                            {l.command_id !== null && (
                                <span className="text-on-surface-variant">#{l.command_id} </span>
                            )}
                            {l.line}
                        </p>
                    ))
                )}
                <div ref={end} />
            </div>

            {confirmRestart && (
                <Dialog
                    title={`Restart ${device.device_code}?`}
                    description="The unit switches itself off and on again and is unreachable for a minute or so. Don't do this while a trip is running: the trip may be interrupted."
                    submitLabel="Restart"
                    destructive
                    onClose={() => setConfirmRestart(false)}
                    onSubmit={() => {
                        setConfirmRestart(false)
                        void run('restart')
                    }}
                />
            )}
        </div>
    )
}
