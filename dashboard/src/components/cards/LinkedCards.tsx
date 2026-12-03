import { CreditCard, Unlink } from 'lucide-react'
import type { Card } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { SearchField } from '../ui/Field'
import { EmptyState } from '../ui/States'
import { initialsOf } from '../layout/initials'

// Look a linked card up without tapping it: by UID, username or name. The server lists
// the first 50 cards that work now. The list itself is loaded by the card service
// (UnitCards), which reloads it after a link or an unlink; this only shows it.
export function LinkedCards({
    cards,
    error,
    typed,
    searching,
    onType,
    canAct,
    onUnlink,
}: {
    cards: Card[] | null // null while loading
    error: string | null
    typed: string
    searching: boolean // the text typed is what the list was loaded for
    onType: (text: string) => void
    canAct: boolean
    onUnlink: (card: Card) => void
}) {
    const search = typed.trim()
    return (
        <section aria-labelledby="linked-cards" className="space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 id="linked-cards" className="text-base font-semibold">
                    Linked cards
                </h3>
                <SearchField label="UID, username or name" value={typed} onChange={onType} />
            </div>
            {error && <Banner>{error}</Banner>}
            {!cards || !searching ? (
                !error && <p className="text-on-surface-variant text-sm">Loading…</p>
            ) : cards.length === 0 ? (
                <EmptyState
                    icon={CreditCard}
                    title={search ? 'No card matches' : 'No card linked yet'}
                >
                    {search
                        ? 'Try part of the UID, or the username.'
                        : 'Read a card above and link it to an account.'}
                </EmptyState>
            ) : (
                <ul className="bg-surface-lowest border-outline-variant divide-outline-variant divide-y overflow-hidden rounded-2xl border">
                    {cards.map((c) => (
                        <li
                            key={c.credential_id}
                            className="flex flex-wrap items-center justify-between gap-x-3 gap-y-2 px-4 py-3"
                        >
                            <div className="flex min-w-0 items-center gap-3">
                                <span
                                    className="bg-primary-container text-on-primary-container grid h-9 w-9 shrink-0 place-items-center rounded-full text-xs font-semibold uppercase"
                                    aria-hidden="true"
                                >
                                    {initialsOf(c.full_name ?? c.username)}
                                </span>
                                <div className="min-w-0">
                                    <p className="truncate text-sm font-medium">
                                        {c.full_name ?? `@${c.username}`}
                                        <span className="text-on-surface-variant font-normal">
                                            {' '}
                                            @{c.username}
                                        </span>
                                    </p>
                                    <p className="text-on-surface-variant text-xs">
                                        <span className="font-mono">{c.nfc_uid}</span> · linked{' '}
                                        {formatDateTime(c.registered_at)}
                                    </p>
                                </div>
                            </div>
                            {canAct && (
                                <Button
                                    size="sm"
                                    variant="dangerText"
                                    icon={Unlink}
                                    onClick={() => onUnlink(c)}
                                >
                                    Unlink
                                </Button>
                            )}
                        </li>
                    ))}
                </ul>
            )}
        </section>
    )
}
