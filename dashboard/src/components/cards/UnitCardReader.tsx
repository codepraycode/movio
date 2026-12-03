import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Check, Clock, Nfc, Plus, Radio, Square, Unlink } from 'lucide-react'
import {
    extendEnrolSession,
    startEnrolSession,
    stopEnrolSession,
    unlinkCard,
    type Card,
    type EnrolTap,
    type TapTraceDevice,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { StatusChip } from '../ui/StatusChip'
import { useEnrolSession } from '../../hooks/useEnrolSession'
import { useNow } from '../../hooks/useNow'
import { useSnackbar } from '../../hooks/useSnackbar'
import { cn } from '../../lib/cn'
import { useCardOwner } from '../../hooks/useCardOwner'
import { CardOwnerDetails } from './CardOwner'
import { LinkDialog } from './LinkDialog'

const END_TEXT = {
    stopped: 'Reading stopped.',
    expired: 'Reading ended: time ran out.',
    trip_started: 'Reading ended: a trip started on this unit.',
} as const

// Card reading on one registered unit, inside its details on Fleet > TapTrace units.
// One tap says who owns a card (and lets an admin unlink it). A card with no owner
// needs 3 separate taps before it can be linked, so a stray read never links the wrong card.
// The reading is kept in the address (?unit=…&session=…), so a reload picks it up again.
export function UnitCardReader({
    device,
    tripRunning,
}: {
    device: TapTraceDevice
    tripRunning: boolean
}) {
    const [params, setParams] = useSearchParams()
    const mine = params.get('unit') === device.device_id
    const sessionId = mine ? params.get('session') : null
    const setSessionId = (id: string | null) => {
        const next = new URLSearchParams(params)
        if (id) {
            next.set('unit', device.device_id)
            next.set('session', id)
        } else {
            next.delete('session')
        }
        setParams(next, { replace: true })
    }

    const { session, error, refresh, live, over, endedBy } = useEnrolSession(sessionId)
    const showSnackbar = useSnackbar()
    const now = useNow()
    const [busy, setBusy] = useState(false)
    const [linking, setLinking] = useState<EnrolTap | null>(null)
    const [unlinking, setUnlinking] = useState<Card | null>(null)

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
        run(async () => setSessionId((await startEnrolSession(device.device_id)).session_id))
    const stop = () => run(async () => (await stopEnrolSession(session!.session_id), refresh()))
    const extend = () =>
        run(async () => {
            await extendEnrolSession(session!.session_id)
            await refresh()
            showSnackbar('Five more minutes.')
        })
    const confirmUnlink = (card: Card) => {
        setUnlinking(null)
        run(async () => {
            await unlinkCard(card.credential_id)
            showSnackbar(`Card ${card.nfc_uid} unlinked from @${card.username}.`)
            await refresh()
        })
    }

    const open = session && !over
    const secondsLeft = session
        ? Math.max(0, Math.round((Date.parse(session.expires_at) - now) / 1000))
        : 0

    return (
        <div className="border-outline-variant bg-surface-lowest space-y-3 rounded-xl border p-4">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <div>
                    <h3 className="font-semibold">Cards</h3>
                    <p className="text-on-surface-variant text-xs">
                        Tap a card on this unit to see who owns it, or to link a new one.
                    </p>
                </div>
                {!sessionId ? (
                    <Button
                        size="sm"
                        icon={Nfc}
                        onClick={start}
                        loading={busy}
                        disabled={tripRunning}
                        title={tripRunning ? 'Not while a trip is running' : undefined}
                    >
                        Read cards
                    </Button>
                ) : (
                    session && (
                        <div className="flex flex-wrap items-center gap-2">
                            {open ? (
                                <>
                                    <StatusChip tone="positive" icon={Radio}>
                                        Reading
                                    </StatusChip>
                                    <span className="text-on-surface-variant flex items-center gap-1 text-xs">
                                        <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                        {Math.floor(secondsLeft / 60)}:
                                        {String(secondsLeft % 60).padStart(2, '0')} left
                                    </span>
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
                    )
                )}
            </div>

            {tripRunning && !sessionId && (
                <p className="text-on-surface-variant text-xs">
                    Cards can&apos;t be read while a trip is running: taps are boardings then.
                </p>
            )}

            {error && sessionId && (
                <Banner>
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

            {session && (
                <>
                    {open && !live && (
                        <Banner tone="warning">
                            Reconnecting to the live feed… checking every 3 seconds.
                        </Banner>
                    )}
                    {!open && (
                        <Banner tone="info">
                            {endedBy ? END_TEXT[endedBy] : 'This reading has ended.'}
                        </Banner>
                    )}
                    {open && (
                        <p className="text-on-surface-variant text-xs leading-relaxed">
                            Hold a card on the unit and lift it. One tap shows its owner. A card
                            with no owner needs {session.confirm_taps} separate taps (about 2
                            seconds apart) before it can be linked.
                        </p>
                    )}
                    {session.taps.length === 0 ? (
                        <p className="text-on-surface-variant text-sm">
                            {open ? 'Waiting for a card…' : 'No card was read.'}
                        </p>
                    ) : (
                        <ul className="divide-outline-variant border-outline-variant divide-y rounded-xl border">
                            {session.taps.map((tap) => (
                                <TapRow
                                    key={tap.uid}
                                    tap={tap}
                                    needed={session.confirm_taps}
                                    canAct={!!open && !busy}
                                    onLink={() => setLinking(tap)}
                                    onUnlink={setUnlinking}
                                />
                            ))}
                        </ul>
                    )}
                </>
            )}

            {linking && session && (
                <LinkDialog
                    sessionId={session.session_id}
                    tap={linking}
                    onClose={() => setLinking(null)}
                    onLinked={(message) => {
                        setLinking(null)
                        showSnackbar(message)
                        refresh()
                    }}
                />
            )}

            {unlinking && (
                <Dialog
                    title={`Unlink card ${unlinking.nfc_uid}?`}
                    description={`@${unlinking.username} will not be able to board with it any more. Their credits stay. The card can be linked again.`}
                    submitLabel="Unlink card"
                    destructive
                    onClose={() => setUnlinking(null)}
                    onSubmit={() => confirmUnlink(unlinking)}
                />
            )}
        </div>
    )
}

function TapRow({
    tap,
    needed,
    canAct,
    onLink,
    onUnlink,
}: {
    tap: EnrolTap
    needed: number
    canAct: boolean
    onLink: () => void
    onUnlink: (card: Card) => void
}) {
    const owner = useCardOwner(tap.uid, tap.linked_to)
    const confirmed = tap.count >= needed

    return (
        <li className="flex flex-wrap items-center justify-between gap-3 px-4 py-3">
            <div className="flex min-w-0 items-center gap-4">
                <span className="font-mono font-medium">{tap.uid}</span>
                {tap.linked_to ? (
                    owner.data ? (
                        <CardOwnerDetails card={owner.data} />
                    ) : (
                        <span className="text-sm">
                            Owned by @{tap.linked_to}
                            {owner.error && (
                                <span className="text-on-surface-variant block text-xs">
                                    {owner.error}
                                </span>
                            )}
                        </span>
                    )
                ) : (
                    <span className="flex items-center gap-2">
                        <span className="text-on-surface-variant text-sm">Not linked</span>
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
                        </span>
                    </span>
                )}
            </div>
            <div>
                {tap.linked_to ? (
                    owner.data &&
                    canAct && (
                        <Button
                            size="sm"
                            variant="dangerText"
                            icon={Unlink}
                            onClick={() => onUnlink(owner.data!)}
                        >
                            Unlink
                        </Button>
                    )
                ) : confirmed ? (
                    canAct && (
                        <Button size="sm" icon={Check} onClick={onLink}>
                            Link to an account
                        </Button>
                    )
                ) : (
                    <span className="text-on-surface-variant text-xs">
                        {needed - tap.count} more tap{needed - tap.count === 1 ? '' : 's'} to link
                    </span>
                )}
            </div>
        </li>
    )
}
