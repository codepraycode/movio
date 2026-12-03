import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Clock, Nfc, Plus, Radio, Square } from 'lucide-react'
import {
    extendEnrolSession,
    startEnrolSession,
    stopEnrolSession,
    type EnrolTap,
    type TapTraceDevice,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { SelectField } from '../ui/Field'
import { Section } from '../ui/Section'
import { StatusChip } from '../ui/StatusChip'
import { useEnrolSession } from '../../hooks/useEnrolSession'
import { useFleet } from '../../hooks/useFleet'
import { useNow } from '../../hooks/useNow'
import { useSnackbar } from '../../hooks/useSnackbar'
import { cn } from '../../lib/cn'

const END_TEXT = {
    stopped: 'Reading stopped.',
    expired: 'Reading ended: time ran out.',
    trip_started: 'Reading ended: a trip started on this unit.',
} as const

// Step 1 and 2 of linking a card: pick a unit, tap the card on it, watch the count.
export function ReadingPanel({
    units,
    onLink,
}: {
    units: TapTraceDevice[] // registered units
    onLink: (sessionId: string, tap: EnrolTap) => void
}) {
    // The session is kept in the address, so a reload picks the same reading up again.
    const [params, setParams] = useSearchParams()
    const sessionId = params.get('session')
    const setSessionId = (id: string | null) => {
        const next = new URLSearchParams(params)
        if (id) next.set('session', id)
        else next.delete('session')
        setParams(next, { replace: true })
    }

    const { session, error, refresh, live, over, endedBy } = useEnrolSession(sessionId)
    const { trips } = useFleet()
    const showSnackbar = useSnackbar()
    const now = useNow()
    const [unitId, setUnitId] = useState('')
    const [busy, setBusy] = useState(false)

    // A unit whose vehicle is on a trip is carrying passengers; the server refuses it too.
    const onTrip = (unit: TapTraceDevice) =>
        !!unit.plate_number && !!trips?.some((t) => t.plate_number === unit.plate_number)

    async function run(action: () => Promise<unknown>) {
        setBusy(true)
        try {
            await action()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not do that.', 'error')
        } finally {
            setBusy(false)
        }
    }

    const start = () =>
        run(async () => {
            const started = await startEnrolSession(unitId)
            setSessionId(started.session_id)
        })

    const stop = () => run(async () => (await stopEnrolSession(session!.session_id), refresh()))
    const extend = () =>
        run(async () => {
            await extendEnrolSession(session!.session_id)
            await refresh()
            showSnackbar('Five more minutes.')
        })

    const open = session && !over
    const secondsLeft = session
        ? Math.max(0, Math.round((Date.parse(session.expires_at) - now) / 1000))
        : 0

    return (
        <Section
            title="Link a card"
            description="Read the card on a TapTrace unit, then give it to an account. The card works on the next trip."
        >
            {error && sessionId && (
                <Banner className="mb-4">
                    {error}{' '}
                    <button
                        type="button"
                        className="font-semibold underline"
                        onClick={() => setSessionId(null)}
                    >
                        Close this reading
                    </button>
                </Banner>
            )}

            {!sessionId ? (
                <div className="flex flex-wrap items-end gap-3">
                    <div className="min-w-64 flex-1">
                        <SelectField
                            label="TapTrace unit"
                            value={unitId}
                            onChange={(e) => setUnitId(e.target.value)}
                            hint="Only registered units can read cards, and not while a trip is running."
                        >
                            <option value="">Choose a unit…</option>
                            {units.map((u) => (
                                <option key={u.device_id} value={u.device_id} disabled={onTrip(u)}>
                                    {u.device_code}
                                    {u.plate_number ? ` · ${u.plate_number}` : ''}
                                    {onTrip(u) ? ' (trip running)' : ''}
                                </option>
                            ))}
                        </SelectField>
                    </div>
                    <Button
                        icon={Nfc}
                        onClick={start}
                        loading={busy}
                        disabled={!unitId}
                        className="mb-0.5"
                    >
                        Start card reading
                    </Button>
                </div>
            ) : session ? (
                <div className="space-y-4">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                        <div className="flex flex-wrap items-center gap-2">
                            <span className="font-mono font-medium">{session.device_code}</span>
                            {open ? (
                                <StatusChip tone="positive" icon={Radio}>
                                    Reading
                                </StatusChip>
                            ) : (
                                <StatusChip tone="neutral">Ended</StatusChip>
                            )}
                            {open && (
                                <span className="text-on-surface-variant flex items-center gap-1 text-xs">
                                    <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                    {Math.floor(secondsLeft / 60)}:
                                    {String(secondsLeft % 60).padStart(2, '0')} left
                                </span>
                            )}
                        </div>
                        <div className="flex gap-2">
                            {open ? (
                                <>
                                    <Button
                                        size="sm"
                                        variant="outlined"
                                        icon={Plus}
                                        onClick={extend}
                                        disabled={busy}
                                    >
                                        5 minutes
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant="tonal"
                                        icon={Square}
                                        onClick={stop}
                                        disabled={busy}
                                    >
                                        Stop
                                    </Button>
                                </>
                            ) : (
                                <Button
                                    size="sm"
                                    variant="tonal"
                                    onClick={() => setSessionId(null)}
                                >
                                    Done
                                </Button>
                            )}
                        </div>
                    </div>

                    {open && !live && (
                        <Banner tone="warning">
                            Reconnecting to the live feed… checking every 3 seconds.
                        </Banner>
                    )}
                    {!open && (
                        <Banner tone="info">
                            {endedBy ? END_TEXT[endedBy] : 'This reading has ended.'} Start a new
                            one to link more cards.
                        </Banner>
                    )}

                    {open && (
                        <p className="text-on-surface-variant leading-relaxed">
                            Hold a card on the unit, lift it, and repeat. {session.confirm_taps}{' '}
                            separate taps confirm it. Leave about 2 seconds between taps.
                        </p>
                    )}

                    {session.taps.length === 0 ? (
                        <p className="text-on-surface-variant">
                            {open ? 'Waiting for a card…' : 'No card was read.'}
                        </p>
                    ) : (
                        <ul className="divide-outline-variant border-outline-variant divide-y rounded-xl border">
                            {session.taps.map((tap) => (
                                <TapRow
                                    key={tap.uid}
                                    tap={tap}
                                    needed={session.confirm_taps}
                                    canLink={!!open}
                                    onLink={() => onLink(session.session_id, tap)}
                                />
                            ))}
                        </ul>
                    )}
                </div>
            ) : null}
        </Section>
    )
}

function TapRow({
    tap,
    needed,
    canLink,
    onLink,
}: {
    tap: EnrolTap
    needed: number
    canLink: boolean
    onLink: () => void
}) {
    const confirmed = tap.count >= needed
    return (
        <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex items-center gap-3">
                <span className="font-mono font-medium">{tap.uid}</span>
                <span
                    className="flex items-center gap-1"
                    aria-label={`${Math.min(tap.count, needed)} of ${needed} taps`}
                >
                    {Array.from({ length: needed }, (_, i) => (
                        <span
                            key={i}
                            className={cn(
                                'h-2.5 w-2.5 rounded-full',
                                i < tap.count ? 'bg-primary' : 'bg-surface-container-high'
                            )}
                            aria-hidden="true"
                        />
                    ))}
                </span>
                <span className="text-on-surface-variant font-mono text-xs">
                    {Math.min(tap.count, needed)}/{needed}
                    {tap.count > needed && ` (${tap.count} taps)`}
                </span>
            </div>
            <div>
                {tap.linked_to ? (
                    <StatusChip tone="warning">
                        Linked to @{tap.linked_to}: unlink it first
                    </StatusChip>
                ) : confirmed ? (
                    canLink && (
                        <Button size="sm" icon={Check} onClick={onLink}>
                            Link to an account
                        </Button>
                    )
                ) : (
                    <span className="text-on-surface-variant text-xs">
                        {needed - tap.count} more tap{needed - tap.count === 1 ? '' : 's'}
                    </span>
                )}
            </div>
        </li>
    )
}
