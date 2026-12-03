import { useCallback, useState } from 'react'
import { getUsers, linkCard, type EnrolTap, type UserSummary } from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Dialog } from '../ui/Dialog'
import { SearchField } from '../ui/Field'
import { useResource } from '../../hooks/useResource'
import { cn } from '../../lib/cn'

// Step 3: pick the account that gets the card. Only accounts without an active card are
// offered; the server checks again (one active card per account, one owner per card).
export function LinkDialog({
    sessionId,
    tap,
    onClose,
    onLinked,
}: {
    sessionId: string
    tap: EnrolTap
    onClose: () => void
    onLinked: (message: string) => void
}) {
    const [search, setSearch] = useState('')
    const [chosen, setChosen] = useState<UserSummary | null>(null)
    const [busy, setBusy] = useState(false)
    const [error, setError] = useState<string | null>(null)

    const wanted = search.trim()
    const load = useCallback(
        async () => (wanted.length >= 2 ? getUsers({ search: wanted, withoutCard: true }) : []),
        [wanted]
    )
    const { data: accounts, error: loadError } = useResource(load, 'Could not search accounts.')

    async function submit() {
        if (!chosen) {
            setError('Choose an account first.')
            return
        }
        setBusy(true)
        setError(null)
        try {
            await linkCard({ uid: tap.uid, user_id: chosen.user_id, session_id: sessionId })
            onLinked(`Card ${tap.uid} linked to @${chosen.username}. It works on the next trip.`)
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not link the card.')
            setBusy(false)
        }
    }

    return (
        <Dialog
            title={`Link card ${tap.uid}`}
            description="Search for the account by username, name, email or matric number. Accounts that already have a card are not listed."
            submitLabel="Link card"
            busy={busy}
            onClose={onClose}
            onSubmit={submit}
        >
            <SearchField label="Find an account" value={search} onChange={setSearch} />
            {(error || loadError) && <Banner>{error ?? loadError}</Banner>}
            {wanted.length < 2 ? (
                <p className="text-on-surface-variant text-xs">Type at least 2 characters.</p>
            ) : !accounts ? (
                <p className="text-on-surface-variant text-xs">Searching…</p>
            ) : accounts.length === 0 ? (
                <p className="text-on-surface-variant text-xs">
                    No account without a card matches.
                </p>
            ) : (
                <ul
                    role="radiogroup"
                    aria-label="Accounts"
                    className="max-h-60 space-y-1 overflow-y-auto"
                >
                    {accounts.map((a) => (
                        <li key={a.user_id}>
                            <button
                                type="button"
                                role="radio"
                                aria-checked={chosen?.user_id === a.user_id}
                                onClick={() => setChosen(a)}
                                className={cn(
                                    'w-full rounded-xl px-3 py-2 text-left',
                                    chosen?.user_id === a.user_id
                                        ? 'bg-primary-container text-on-primary-container'
                                        : 'hover:bg-surface-low'
                                )}
                            >
                                <span className="block font-medium">
                                    {a.full_name ?? a.username}
                                </span>
                                <span className="text-on-surface-variant block text-xs">
                                    @{a.username} · {a.email}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </Dialog>
    )
}
