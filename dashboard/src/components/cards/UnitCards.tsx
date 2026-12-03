import { useCallback, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Clock, Nfc, Plus, Radio, Square, WifiOff } from 'lucide-react'
import {
    extendEnrolSession,
    getCards,
    startEnrolSession,
    stopEnrolSession,
    unlinkCard,
    type Card,
    type EnrolTap,
    type TapTraceDevice,
} from '../../lib/api'
import { useDebouncedValue } from '../../hooks/useDebouncedValue'
import { useEnrolSession } from '../../hooks/useEnrolSession'
import { useNow } from '../../hooks/useNow'
import { useResource } from '../../hooks/useResource'
import { useSnackbar } from '../../hooks/useSnackbar'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Dialog } from '../ui/Dialog'
import { Card as Panel } from '../ui/Page'
import { LinkDialog } from './LinkDialog'
import { LinkedCards } from './LinkedCards'
import { TapCard } from './TapCard'

const END_TEXT = {
    stopped: 'Reading stopped.',
    expired: 'Reading ended: time ran out.',
    trip_started: 'Reading ended: a trip started on this unit.',
} as const

const WINDOW_S = 300 // a reading lasts 5 minutes, and "5 minutes" adds 5 more

const STEPS = [
    'Start reading on this unit',
    'Hold a card on it, then lift it',
    'See who owns it, or link it to an account',
]

// The unit's card service: read a card to see who owns it, link a new card to an account,
// unlink one, or look a linked card up. Cards are read BY this unit, so the service lives
// on its screen. The reading is kept in the address (?session=…), so a reload picks it up again.
export function UnitCards({
    device,
    tripRunning,
}: {
    device: TapTraceDevice
    tripRunning: boolean
}) {
    const [params, setParams] = useSearchParams()
    const sessionId = params.get('session')
    const setSessionId = (id: string | null) => {
        const next = new URLSearchParams(params)
        if (id) next.set('session', id)
        else next.delete('session')
        setParams(next, { replace: true })
    }

    const { session, error, refresh, live, over, endedBy } = useEnrolSession(sessionId)
    const showSnackbar = useSnackbar()
    const now = useNow()
    const [busy, setBusy] = useState(false)
    const [linking, setLinking] = useState<EnrolTap | null>(null)
    const [unlinking, setUnlinking] = useState<Card | null>(null)
    // The linked-cards lookup: what is typed, and the list for it (after a pause in typing).
    const [typed, setTyped] = useState('')
    const wanted = useDebouncedValue(typed.trim(), 300)
    const loadCards = useCallback(() => getCards(wanted || undefined), [wanted])
    const linked = useResource(loadCards, 'Could not load the linked cards.')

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
            void linked.refresh()
            await refresh()
        })
    }

    const open = session && !over
    const secondsLeft = session
        ? Math.max(0, Math.round((Date.parse(session.expires_at) - now) / 1000))
        : 0
    // The server refuses card reading on a unit that reports health and is offline.
    const offline = !!device.health_at && !device.online
    const blocked = tripRunning
        ? 'Cards cannot be read while a trip is running: taps are boardings then.'
        : offline
          ? 'This unit is offline, so it cannot read cards right now.'
          : null
    // Newest read first.
    const taps = session ? [...session.taps].sort((a, b) => b.last_at.localeCompare(a.last_at)) : []

    return (
        <div className="space-y-5">
            <Panel className="p-4 sm:p-5">
                <div className="flex flex-wrap items-start justify-between gap-4">
                    <div className="flex min-w-0 items-start gap-3">
                        <span
                            className={
                                open
                                    ? 'bg-primary text-on-primary relative grid h-11 w-11 shrink-0 place-items-center rounded-full'
                                    : 'bg-surface-container text-on-surface-variant grid h-11 w-11 shrink-0 place-items-center rounded-full'
                            }
                        >
                            {open && (
                                <span className="bg-primary animate-live-pulse absolute inset-0 rounded-full" />
                            )}
                            <Nfc className="relative h-5 w-5" aria-hidden="true" />
                        </span>
                        <div className="min-w-0">
                            <h2 className="text-base font-semibold">
                                {open ? `Reading on ${device.device_code}` : 'Card reader'}
                            </h2>
                            <p className="text-on-surface-variant mt-0.5 text-sm">
                                {open
                                    ? 'Tap a card on the unit now.'
                                    : 'Find out who owns a card, or link a new one to an account.'}
                            </p>
                        </div>
                    </div>

                    {!sessionId ? (
                        <Button
                            icon={Nfc}
                            onClick={start}
                            loading={busy}
                            disabled={!!blocked}
                            className="max-sm:w-full"
                        >
                            Read cards
                        </Button>
                    ) : (
                        session && (
                            <div className="flex flex-wrap items-center gap-2 max-sm:w-full">
                                {open ? (
                                    <>
                                        <Button
                                            size="sm"
                                            variant="outlined"
                                            icon={Plus}
                                            onClick={extend}
                                            disabled={busy}
                                            className="max-sm:flex-1"
                                        >
                                            5 minutes
                                        </Button>
                                        <Button
                                            size="sm"
                                            variant="tonal"
                                            icon={Square}
                                            onClick={stop}
                                            disabled={busy}
                                            className="max-sm:flex-1"
                                        >
                                            Stop
                                        </Button>
                                    </>
                                ) : (
                                    <>
                                        <Button
                                            size="sm"
                                            variant="tonal"
                                            onClick={() => setSessionId(null)}
                                            className="max-sm:flex-1"
                                        >
                                            Done
                                        </Button>
                                    </>
                                )}
                            </div>
                        )
                    )}
                </div>

                {open && (
                    <div className="mt-4">
                        <div className="flex items-center justify-between text-xs">
                            <span className="text-primary flex items-center gap-1.5 font-medium">
                                <Radio className="h-3.5 w-3.5" aria-hidden="true" />
                                Reading{live ? ' · live' : ''}
                            </span>
                            <span className="text-on-surface-variant flex items-center gap-1">
                                <Clock className="h-3.5 w-3.5" aria-hidden="true" />
                                {Math.floor(secondsLeft / 60)}:
                                {String(secondsLeft % 60).padStart(2, '0')} left
                            </span>
                        </div>
                        <div
                            className="bg-surface-container mt-1.5 h-1.5 overflow-hidden rounded-full"
                            role="progressbar"
                            aria-label="Reading time left"
                            aria-valuemin={0}
                            aria-valuemax={WINDOW_S}
                            aria-valuenow={Math.min(secondsLeft, WINDOW_S)}
                        >
                            <div
                                className="bg-primary h-full rounded-full transition-[width] duration-1000 ease-linear"
                                style={{ width: `${Math.min(secondsLeft / WINDOW_S, 1) * 100}%` }}
                            />
                        </div>
                        <p className="text-on-surface-variant mt-2 text-xs leading-relaxed">
                            One tap shows who owns a card. A card with no owner needs{' '}
                            {session.confirm_taps} separate taps, about 2 seconds apart, before it
                            can be linked.
                        </p>
                    </div>
                )}

                {!sessionId && (
                    <ol className="mt-4 grid gap-2 sm:grid-cols-3">
                        {STEPS.map((text, i) => (
                            <li
                                key={text}
                                className="bg-surface-low flex items-center gap-3 rounded-xl px-3 py-2.5 text-xs"
                            >
                                <span className="bg-surface-lowest border-outline-variant grid h-6 w-6 shrink-0 place-items-center rounded-full border font-mono text-[11px] font-semibold">
                                    {i + 1}
                                </span>
                                {text}
                            </li>
                        ))}
                    </ol>
                )}

                {blocked && !sessionId && (
                    <p className="text-on-surface-variant mt-3 flex items-center gap-2 text-xs">
                        {offline && <WifiOff className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />}
                        {blocked}
                    </p>
                )}
            </Panel>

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
                <section aria-label="Cards read" className="space-y-3">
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
                    <h3 className="text-base font-semibold">
                        Cards read
                        {taps.length > 0 && (
                            <span className="text-on-surface-variant ml-2 font-mono text-sm font-normal">
                                {taps.length}
                            </span>
                        )}
                    </h3>
                    {taps.length === 0 ? (
                        <p className="text-on-surface-variant bg-surface-lowest border-outline-variant rounded-2xl border border-dashed px-4 py-8 text-center text-sm">
                            {open ? 'Waiting for a card…' : 'No card was read.'}
                        </p>
                    ) : (
                        <ul className="grid gap-3 lg:grid-cols-2">
                            {taps.map((tap) => (
                                <TapCard
                                    key={tap.uid}
                                    tap={tap}
                                    needed={session.confirm_taps}
                                    canAct={!!open && !busy}
                                    now={now}
                                    onLink={() => setLinking(tap)}
                                    onUnlink={setUnlinking}
                                />
                            ))}
                        </ul>
                    )}
                </section>
            )}

            <LinkedCards
                cards={linked.data}
                error={linked.error}
                typed={typed}
                searching={wanted === typed.trim()}
                onType={setTyped}
                canAct={!busy}
                onUnlink={setUnlinking}
            />

            {linking && session && (
                <LinkDialog
                    sessionId={session.session_id}
                    tap={linking}
                    onClose={() => setLinking(null)}
                    onLinked={(message) => {
                        setLinking(null)
                        showSnackbar(message)
                        void linked.refresh()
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
