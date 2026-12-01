import { useState } from 'react'
import { Finance } from '../components/analytics/Finance'
import { Operations } from '../components/analytics/Operations'
import { Page } from '../components/ui/Page'
import { PeriodPicker } from '../components/ui/PeriodPicker'
import { Tabs } from '../components/ui/Tabs'
import { useQueryParam } from '../hooks/useQueryParam'
import type { PeriodDays } from '../lib/api'

const TABS = ['operations', 'finance'] as const

export default function Analytics() {
    const [tab, setTab] = useQueryParam('tab', TABS)
    const [days, setDays] = useState<PeriodDays>('30')

    return (
        <Page
            title="Analytics"
            description="How the service is running, and how the money moves."
            action={<PeriodPicker value={days} onChange={setDays} />}
        >
            <Tabs
                label="Kind of analytics"
                value={tab}
                onChange={setTab}
                tabs={[
                    { value: 'operations', label: 'Operations' },
                    { value: 'finance', label: 'Financial' },
                ]}
            />
            {tab === 'operations' ? <Operations days={days} /> : <Finance days={days} />}
        </Page>
    )
}
