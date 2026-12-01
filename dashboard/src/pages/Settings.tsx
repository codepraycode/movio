import { AccountRequests } from '../components/settings/AccountRequests'
import { Access } from '../components/settings/Access'
import { General } from '../components/settings/General'
import { System } from '../components/settings/System'
import { Banner } from '../components/ui/Banner'
import { Card, Page } from '../components/ui/Page'
import { LoadingRows } from '../components/ui/States'
import { Tabs } from '../components/ui/Tabs'
import { getSettings } from '../lib/api'
import { useAutoRefresh } from '../hooks/useAutoRefresh'
import { useFleet } from '../hooks/useFleet'
import { useQueryParam } from '../hooks/useQueryParam'
import { useResource } from '../hooks/useResource'

const TABS = ['general', 'access', 'requests', 'system'] as const

export default function Settings() {
    const [tab, setTab] = useQueryParam('tab', TABS)
    const settings = useResource(getSettings, 'Could not load the settings.')
    const { deletionRequests } = useFleet()
    // The bridge's state is only worth showing if it is current.
    useAutoRefresh(settings.refresh, tab === 'system' ? 10_000 : null)

    return (
        <Page title="Settings" description="The rules, the people and the connections." narrow>
            <Tabs
                label="Settings sections"
                value={tab}
                onChange={setTab}
                tabs={[
                    { value: 'general', label: 'General' },
                    { value: 'access', label: 'People & access' },
                    {
                        value: 'requests',
                        label: 'Account requests',
                        count: deletionRequests ?? undefined,
                    },
                    { value: 'system', label: 'System' },
                ]}
            />

            {tab === 'access' ? (
                <Access />
            ) : tab === 'requests' ? (
                <AccountRequests />
            ) : (
                <>
                    {settings.error && <Banner>{settings.error}</Banner>}
                    {!settings.data ? (
                        !settings.error && (
                            <Card>
                                <LoadingRows />
                            </Card>
                        )
                    ) : tab === 'general' ? (
                        <General settings={settings.data} onSaved={settings.refresh} />
                    ) : (
                        <System system={settings.data.system} />
                    )}
                </>
            )}
        </Page>
    )
}
