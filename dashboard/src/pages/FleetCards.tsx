import { useState, type ReactNode } from 'react'
import { getDevices, type EnrolTap } from '../lib/api'
import { CardList } from '../components/cards/CardList'
import { LinkDialog } from '../components/cards/LinkDialog'
import { ReadingPanel } from '../components/cards/ReadingPanel'
import { Banner } from '../components/ui/Banner'
import { Page } from '../components/ui/Page'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'

// Fleet > Cards: read a card on a unit, link it to an account, unlink it later.
export default function FleetCards({ tabs }: { tabs: ReactNode }) {
    const { data: devices, error } = useResource(getDevices, 'Could not load the units.')
    const showSnackbar = useSnackbar()
    const [linking, setLinking] = useState<{ sessionId: string; tap: EnrolTap } | null>(null)
    const [linkedCount, setLinkedCount] = useState(0)

    const registered = (devices ?? []).filter((d) => d.status === 'registered')

    return (
        <Page title="Fleet" description="Link a card to an account, or take it back.">
            {tabs}
            {error && <Banner>{error}</Banner>}
            <ReadingPanel
                units={registered}
                onLink={(sessionId, tap) => setLinking({ sessionId, tap })}
            />
            <CardList reloadKey={linkedCount} />
            {linking && (
                <LinkDialog
                    sessionId={linking.sessionId}
                    tap={linking.tap}
                    onClose={() => setLinking(null)}
                    onLinked={(message) => {
                        setLinking(null)
                        setLinkedCount((n) => n + 1)
                        showSnackbar(message)
                    }}
                />
            )}
        </Page>
    )
}
