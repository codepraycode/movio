import { useCallback, useState } from 'react'
import { getCards, unlinkCard, type Card } from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { DataTable } from '../ui/DataTable'
import { Dialog } from '../ui/Dialog'
import { SearchField } from '../ui/Field'
import { Section } from '../ui/Section'
import { useAutoRefresh } from '../../hooks/useAutoRefresh'
import { useResource } from '../../hooks/useResource'
import { useSnackbar } from '../../hooks/useSnackbar'
import { formatDateTime } from '../../lib/format'

// Step 4: the cards that work now. Unlinking turns a card off at once; the account can
// then get another card, and the card can go to another account. History is kept.
export function CardList({ reloadKey }: { reloadKey: number }) {
    const [search, setSearch] = useState('')
    const wanted = search.trim()
    // reloadKey changes after a link, which makes this load again.
    const load = useCallback(
        () => getCards(wanted || undefined).then((rows) => ({ rows, reloadKey })),
        [wanted, reloadKey]
    )
    const { data, error, refresh } = useResource(load, 'Could not load the cards.')
    useAutoRefresh(refresh, 30_000)
    const showSnackbar = useSnackbar()
    const [unlinking, setUnlinking] = useState<Card | null>(null)
    const [busy, setBusy] = useState(false)

    async function confirmUnlink() {
        if (!unlinking) return
        setBusy(true)
        try {
            await unlinkCard(unlinking.credential_id)
            showSnackbar(`Card ${unlinking.nfc_uid} unlinked from @${unlinking.username}.`)
            setUnlinking(null)
            await refresh()
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not unlink the card.', 'error')
            setUnlinking(null)
        } finally {
            setBusy(false)
        }
    }

    return (
        <Section
            title="Linked cards"
            description="Cards that work now. Showing the 50 most recent."
            action={
                <SearchField label="Search card or account" value={search} onChange={setSearch} />
            }
            flush
        >
            {error && <Banner className="mx-5 mb-4">{error}</Banner>}
            <DataTable
                rows={data?.rows ?? []}
                rowKey={(c) => c.credential_id}
                empty={data ? (wanted ? 'No card matches.' : 'No card is linked yet.') : 'Loading…'}
                columns={[
                    { header: 'Card', cell: (c) => <span className="font-mono">{c.nfc_uid}</span> },
                    {
                        header: 'Account',
                        cell: (c) => (
                            <>
                                {c.full_name ?? c.username}
                                <span className="text-on-surface-variant block text-xs">
                                    @{c.username}
                                </span>
                            </>
                        ),
                    },
                    { header: 'Linked', cell: (c) => formatDateTime(c.registered_at) },
                    {
                        header: 'Linked by',
                        cell: (c) => (c.linked_by_username ? `@${c.linked_by_username}` : '—'),
                    },
                    {
                        header: '',
                        cell: (c) => (
                            <span className="flex justify-end">
                                <Button
                                    size="sm"
                                    variant="dangerText"
                                    onClick={() => setUnlinking(c)}
                                >
                                    Unlink
                                </Button>
                            </span>
                        ),
                    },
                ]}
            />
            {unlinking && (
                <Dialog
                    title={`Unlink card ${unlinking.nfc_uid}?`}
                    description={`@${unlinking.username} will not be able to board with it any more. Their credits stay. The card can be linked again.`}
                    submitLabel="Unlink card"
                    destructive
                    busy={busy}
                    onClose={() => setUnlinking(null)}
                    onSubmit={confirmUnlink}
                />
            )}
        </Section>
    )
}
