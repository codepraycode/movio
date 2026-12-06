import { useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen } from 'lucide-react'
import { sendDeviceCommand, type CheckName, type TapTraceDevice } from '../../lib/api'
import type { useDeviceConsole } from '../../hooks/useDeviceConsole'
import { useSnackbar } from '../../hooks/useSnackbar'
import { Dialog } from '../ui/Dialog'
import { CheckControls } from './CheckControls'
import { CheckRuns } from './CheckRuns'
import { CheckState } from './CheckState'
import { LogViewer } from './LogViewer'
import { activeCheck, describe, type CheckSuggestion } from './checks'
import { buildTimeline } from './console-log'

// Remote checks for one registered unit, top to bottom: what it is doing now, the checks you
// can ask for, the checks already asked, and a console of what it says back. Nothing is queued:
// a command goes only to a unit that is online, and the backend refuses it otherwise.
export function UnitChecks({
    device,
    console: unitConsole,
    suggested = [],
    now,
    live,
}: {
    device: TapTraceDevice
    // The unit's commands and console lines, loaded by the page so that it and this tab agree.
    console: ReturnType<typeof useDeviceConsole>
    // Checks the screen recommends right now; their rows are marked.
    suggested?: CheckSuggestion[]
    now: number // the page's clock, so elapsed times keep moving
    live: boolean // the socket is up
}) {
    const { commands, error, lines, refresh } = unitConsole
    const showSnackbar = useSnackbar()
    const [busy, setBusy] = useState<string | null>(null)
    const [confirmRestart, setConfirmRestart] = useState(false)
    const [runFilter, setRunFilter] = useState<number | null>(null)
    const logBox = useRef<HTMLDivElement>(null)

    // Firmware 11 never sends health and never listens for commands: say so instead of
    // letting every button run into "no answer".
    const understandsCommands = !!device.health_at
    const unavailable = !device.online ? 'offline' : !understandsCommands ? 'old' : null

    async function run(command: CheckName, minutes?: number) {
        const key = `${command}${minutes ?? ''}`
        setBusy(key)
        try {
            const sent = await sendDeviceCommand(device.device_id, command, minutes)
            showSnackbar(`${describe(sent)} sent to ${device.device_code}.`)
            setRunFilter(null) // so the new check's lines are not hidden by an old filter
            refresh()
            // On a phone the console is below the buttons: bring it into view.
            if (!window.matchMedia('(min-width: 1024px)').matches) {
                logBox.current?.scrollIntoView({ behavior: 'smooth', block: 'start' })
            }
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not send that.', 'error')
        } finally {
            setBusy(null)
        }
    }

    const runTitle = (id: number) => {
        const c = commands?.find((x) => x.command_id === id)
        return c ? describe(c) : 'an older check'
    }
    const entries = buildTimeline(lines, commands)
    const checkRunning =
        activeCheck(commands) !== null || (!!device.health?.mode && device.health.mode !== 'normal')

    return (
        <div className="space-y-4">
            <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-1">
                <p className="text-on-surface-variant max-w-2xl text-xs leading-relaxed">
                    Ask the unit to check itself and watch what it says. Nothing is saved for later:
                    a check goes only to a unit that is online.
                </p>
                {/* New tab: the guide is read while a check runs, without losing this console. */}
                <Link
                    to="/fleet/checks-guide"
                    target="_blank"
                    className="text-primary inline-flex items-center gap-1 text-xs font-medium hover:underline"
                >
                    <BookOpen className="size-3.5" /> What each check does
                </Link>
            </div>

            {unavailable === 'offline' && (
                <p className="bg-warning-container text-on-warning-container rounded-xl px-4 py-3 text-xs">
                    This unit is offline, so commands can&apos;t reach it. They are not saved for
                    later. The console below still shows what it said before.
                </p>
            )}
            {unavailable === 'old' && (
                <p className="bg-surface-container text-on-surface-variant rounded-xl px-4 py-3 text-xs">
                    This unit has never sent a health report, so it runs firmware 11, which
                    doesn&apos;t listen for commands. Firmware 12 does.
                </p>
            )}
            {error && <p className="text-error text-xs">{error}</p>}

            <CheckState device={device} commands={commands} now={now} />

            <div className="grid gap-4 lg:grid-cols-[22rem_minmax(0,1fr)] lg:items-start">
                <div className="space-y-4">
                    <CheckControls
                        device={device}
                        commands={commands}
                        suggested={suggested}
                        unavailable={!!unavailable}
                        busy={busy}
                        checkRunning={checkRunning}
                        onRun={run}
                        onRestart={() => setConfirmRestart(true)}
                    />
                    <CheckRuns
                        commands={commands}
                        selected={runFilter}
                        onSelect={setRunFilter}
                        now={now}
                    />
                </div>
                {/* Wide screens: stays in view while the buttons beside it scroll. */}
                <div ref={logBox} className="scroll-mt-4 lg:sticky lg:top-4">
                    <LogViewer
                        entries={entries}
                        deviceCode={device.device_code}
                        runTitle={runTitle}
                        runFilter={runFilter}
                        onRunFilter={setRunFilter}
                        live={live}
                        className="h-[28rem] lg:h-[calc(100vh-2rem)] lg:max-h-[46rem] lg:min-h-[28rem]"
                    />
                </div>
            </div>

            {confirmRestart && (
                <Dialog
                    title={`Restart ${device.device_code}?`}
                    description={`The unit switches itself off and on again and is unreachable for a minute or so. Don't do this while a trip is running: the trip may be interrupted.`}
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
