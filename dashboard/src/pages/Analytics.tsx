import { useState } from 'react'
import { Finance } from '../components/analytics/Finance'
import { Operations } from '../components/analytics/Operations'
import { Page } from '../components/ui/Page'
import { PeriodPicker } from '../components/ui/PeriodPicker'
import { Tabs } from '../components/ui/Tabs'
import { Users } from '../components/analytics/Users'
import { useQueryParam } from '../hooks/useQueryParam'
import type { PeriodDays } from '../lib/api'

const TABS = ['operations', 'finance', 'users'] as const

export default function Analytics() {
    const [tab, setTab] = useQueryParam('tab', TABS)
    const [days, setDays] = useState<PeriodDays>('30')

    return (
        <Page
            title="Analytics"
            description="How the service is running, how the money moves, and who uses it."
            action={<PeriodPicker value={days} onChange={setDays} />}
        >
            <Tabs
                label="Kind of analytics"
                value={tab}
                onChange={setTab}
                tabs={[
                    { value: 'operations', label: 'Operations' },
                    { value: 'finance', label: 'Financial' },
                    { value: 'users', label: 'Users' },
                ]}
            />
            {tab === 'operations' && <Operations days={days} />}
            {tab === 'finance' && <Finance days={days} />}
            {tab === 'users' && <Users days={days} />}
        </Page>
    )
}
