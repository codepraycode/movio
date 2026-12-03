import { useCallback, useState } from 'react'
import { ChevronLeft, ChevronRight, CreditCard, ShieldCheck } from 'lucide-react'
import {
    getPeople,
    getPeopleSummary,
    type PeriodDays,
    type Person,
    type PersonKind,
    type PersonStage,
    type UserRole,
} from '../lib/api'
import { Bars } from '../components/charts/Bars'
import { SERIES } from '../components/charts/series'
import { ShareBars } from '../components/analytics/ShareBars'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { DataTable } from '../components/ui/DataTable'
import { SearchField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { PeriodPicker } from '../components/ui/PeriodPicker'
import { Section } from '../components/ui/Section'
import { Segmented } from '../components/ui/Segmented'
import { LoadingRows } from '../components/ui/States'
import { StatTile } from '../components/ui/StatTile'
import { StatusChip } from '../components/ui/StatusChip'
import { useAuth } from '../hooks/useAuth'
import { useDebouncedValue } from '../hooks/useDebouncedValue'
import { useResource } from '../hooks/useResource'
import { formatDay, formatNumber, formatShare } from '../lib/format'

const ROLE_LABEL: Record<UserRole, string> = {
    user: 'Passenger',
    driver: 'Driver',
    transport_personnel: 'Transport desk',
}

const PERIOD_WORDS: Record<PeriodDays, string> = {
    '7': 'the last 7 days',
    '30': 'the last 30 days',
    '90': 'the last 90 days',
    all: 'all time',
}

// Dates on this page can be from any year, so the year is always shown.
const formatDate = (iso: string) =>
    new Date(iso).toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' })

// Everyone who joined MovIO, and how far they have got. Super admin only, because
// the list shows contact details; the backend enforces the same rule.
export default function People() {
    const { user } = useAuth()
    const [days, setDays] = useState<PeriodDays>('30')

    return (
        <Page
            title="People"
            description="Who joined MovIO, and how far they have got since."
            action={user?.is_super_admin && <PeriodPicker value={days} onChange={setDays} />}
        >
            {user?.is_super_admin ? (
                <>
                    <Summary days={days} />
                    <PeopleList days={days} />
                </>
            ) : (
                <Banner tone="info">Only the super admin can see the people who joined.</Banner>
            )}
        </Page>
    )
}

function Summary({ days }: { days: PeriodDays }) {
    const load = useCallback(() => getPeopleSummary(days), [days])
    const { data, error } = useResource(load, 'Could not load the sign-up figures.')

    if (!data) {
        return error ? (
            <Banner>{error}</Banner>
        ) : (
            <Card>
                <LoadingRows />
            </Card>
        )
    }
    const { totals: t, progress: p, kinds: k } = data
    const median = p.median_days_to_first_ride

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="Accounts"
                    value={formatNumber(t.accounts)}
                    note="Everyone with an account today"
                />
                <StatTile
                    label="Joined"
                    value={formatNumber(t.joined)}
                    note={
                        t.joined_before === null
                            ? 'Since MovIO started'
                            : `${formatNumber(t.joined_before)} in the ${days} days before`
                    }
                />
                <StatTile
                    label="New passengers who rode"
                    value={formatNumber(p.boarded)}
                    note={formatShare(p.boarded, p.passengers)}
                />
                <StatTile
                    label="Days to first ride"
                    value={median === null ? '—' : formatNumber(median, 1)}
                    note={
                        median === null
                            ? 'Nobody who joined in this period has ridden yet'
                            : 'Middle value, joining to first boarding'
                    }
                />
            </div>

            <Section title="Joined per day">
                <Bars
                    data={data.daily}
                    x="day"
                    formatX={formatDay}
                    series={[{ key: 'joined', label: 'Joined', color: SERIES.first }]}
                />
            </Section>

            <div className="grid items-start gap-4 xl:grid-cols-2">
                <Section
                    title="Where new passengers have got"
                    description={`Passengers who joined in ${PERIOD_WORDS[days]}, as of now. Each step is counted on its own: a cash top-up can come before a card.`}
                >
                    <ShareBars
                        whole={p.passengers}
                        steps={[
                            { label: 'Joined', value: p.passengers },
                            { label: 'Added name and matric no.', value: p.profile_complete },
                            { label: 'Have a card linked', value: p.with_card },
                            { label: 'Topped up', value: p.topped_up },
                            { label: 'Boarded', value: p.boarded },
                        ]}
                    />
                </Section>
                <Section
                    title="Who joined"
                    description={`Accounts made in ${PERIOD_WORDS[days]}, by what they do today. An admin is not counted as a passenger.`}
                >
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5 text-sm">
                        <dt className="text-on-surface-variant">Passengers</dt>
                        <dd className="text-right font-mono">{formatNumber(k.passengers)}</dd>
                        <dt className="text-on-surface-variant">Drivers</dt>
                        <dd className="text-right font-mono">{formatNumber(k.drivers)}</dd>
                        <dt className="text-on-surface-variant">Transport desk staff</dt>
                        <dd className="text-right font-mono">
                            {formatNumber(k.transport_personnel)}
                        </dd>
                        <dt className="text-on-surface-variant">Dashboard admins</dt>
                        <dd className="text-right font-mono">{formatNumber(k.admins)}</dd>
                    </dl>
                </Section>
            </div>
        </>
    )
}

function PeopleList({ days }: { days: PeriodDays }) {
    const [search, setSearch] = useState('')
    const [kind, setKind] = useState<PersonKind>('all')
    const [stage, setStage] = useState<PersonStage>('all')
    const [page, setPage] = useState(1)
    const settledSearch = useDebouncedValue(search, 300)

    const load = useCallback(
        () => getPeople({ days, search: settledSearch, kind, stage, page }),
        [days, settledSearch, kind, stage, page]
    )
    const { data, error } = useResource(load, 'Could not load the people.')

    // Any new filter starts again from the first page.
    function filter<T>(set: (value: T) => void) {
        return (value: T) => {
            set(value)
            setPage(1)
        }
    }

    const first = data ? (data.page - 1) * data.page_size + 1 : 0
    const last = data ? first + data.people.length - 1 : 0

    return (
        <Section
            title="People who joined"
            description={`Joined in ${PERIOD_WORDS[days]}, newest first. Rides leave out simulated trips.`}
            flush
        >
            <div className="space-y-3 px-5 pb-4">
                <SearchField
                    label="Search name, email, matric"
                    value={search}
                    onChange={filter(setSearch)}
                />
                <Segmented
                    label="Kind of account"
                    value={kind}
                    onChange={filter(setKind)}
                    options={[
                        { value: 'all', label: 'Everyone' },
                        { value: 'passenger', label: 'Passengers' },
                        { value: 'driver', label: 'Drivers' },
                        { value: 'transport_personnel', label: 'Transport desk' },
                        { value: 'admin', label: 'Admins' },
                    ]}
                />
                <Segmented
                    label="How far they have got"
                    value={stage}
                    onChange={filter(setStage)}
                    options={[
                        { value: 'all', label: 'Any' },
                        { value: 'no_card', label: 'No card yet' },
                        { value: 'no_topup', label: 'Never topped up' },
                        { value: 'never_boarded', label: 'Never boarded' },
                    ]}
                />
            </div>

            {error && <Banner>{error}</Banner>}
            {!data ? (
                !error && <LoadingRows />
            ) : (
                <>
                    <DataTable
                        rows={data.people}
                        rowKey={(r) => r.user_id}
                        empty="Nobody matches."
                        columns={[
                            { header: 'Person', cell: (r) => <PersonCell person={r} /> },
                            { header: 'Joined', cell: (r) => formatDate(r.joined_at) },
                            { header: 'Kind', cell: (r) => <KindCell person={r} /> },
                            {
                                header: 'Credits',
                                cell: (r) => formatNumber(r.balance_credits),
                                number: true,
                            },
                            {
                                header: 'Top-ups',
                                cell: (r) => formatNumber(r.top_ups),
                                number: true,
                            },
                            {
                                header: 'Rides',
                                cell: (r) => formatNumber(r.boardings),
                                number: true,
                            },
                            {
                                header: 'Last ride',
                                cell: (r) =>
                                    r.last_boarded_at ? formatDate(r.last_boarded_at) : '—',
                            },
                        ]}
                    />
                    {data.total > 0 && (
                        <div className="text-on-surface-variant flex items-center justify-between gap-3 px-5 py-3 text-sm">
                            <span>
                                {formatNumber(first)}–{formatNumber(last)} of{' '}
                                {formatNumber(data.total)}
                            </span>
                            <div className="flex gap-2">
                                <Button
                                    variant="outlined"
                                    size="sm"
                                    icon={ChevronLeft}
                                    disabled={page <= 1}
                                    onClick={() => setPage(page - 1)}
                                >
                                    Previous
                                </Button>
                                <Button
                                    variant="outlined"
                                    size="sm"
                                    icon={ChevronRight}
                                    disabled={last >= data.total}
                                    onClick={() => setPage(page + 1)}
                                >
                                    Next
                                </Button>
                            </div>
                        </div>
                    )}
                </>
            )}
        </Section>
    )
}

function PersonCell({ person }: { person: Person }) {
    const extra = [person.matric_no, person.phone].filter(Boolean).join(' · ')
    return (
        <div className="min-w-0">
            <p className="font-medium break-words">
                {person.full_name ?? `@${person.username}`}
                {person.full_name && (
                    <span className="text-on-surface-variant font-normal"> @{person.username}</span>
                )}
            </p>
            <p className="text-on-surface-variant text-xs break-all">{person.email}</p>
            {extra && <p className="text-on-surface-variant text-xs">{extra}</p>}
        </div>
    )
}

function KindCell({ person }: { person: Person }) {
    return (
        <div className="flex flex-wrap gap-1.5">
            {/* An admin with no transport role is just an admin, never a passenger. */}
            {!(person.is_admin && person.role === 'user') && <span>{ROLE_LABEL[person.role]}</span>}
            {person.is_admin && (
                <StatusChip tone="neutral" icon={ShieldCheck}>
                    Admin
                </StatusChip>
            )}
            {person.has_card && (
                <StatusChip tone="positive" icon={CreditCard}>
                    Card
                </StatusChip>
            )}
        </div>
    )
}
