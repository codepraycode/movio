import { useCallback } from 'react'
import { getUsersReport, type PeriodDays, type UsersReport } from '../../lib/api'
import { Bars } from '../charts/Bars'
import { SERIES } from '../charts/series'
import { Banner } from '../ui/Banner'
import { Card } from '../ui/Page'
import { Section } from '../ui/Section'
import { LoadingRows } from '../ui/States'
import { StatTile } from '../ui/StatTile'
import { DailyFigures } from './DailyFigures'
import { useResource } from '../../hooks/useResource'
import { formatDay, formatNumber } from '../../lib/format'

// "3 of 12 (25%)"; no percentage when there is nothing to divide by.
function share(part: number, whole: number) {
    return whole > 0
        ? `${formatNumber(part)} of ${formatNumber(whole)} (${Math.round((part / whole) * 100)}%)`
        : formatNumber(part)
}

// One bar per step, as a share of all passenger accounts.
function Progress({ progress }: { progress: UsersReport['progress'] }) {
    const steps = [
        { label: 'Signed up', value: progress.signed_up },
        { label: 'Have a card linked', value: progress.with_card },
        { label: 'Topped up at least once', value: progress.topped_up },
        { label: 'Boarded at least once', value: progress.rode },
    ]
    const whole = progress.signed_up
    return (
        <ul className="space-y-3 px-5 pb-5">
            {steps.map((step) => (
                <li key={step.label}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span>{step.label}</span>
                        <span className="text-on-surface-variant font-mono text-xs">
                            {share(step.value, whole)}
                        </span>
                    </div>
                    <div className="bg-surface-container mt-1 h-2 overflow-hidden rounded-full">
                        <div
                            className="bg-primary h-full rounded-full"
                            style={{ width: whole > 0 ? `${(step.value / whole) * 100}%` : 0 }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    )
}

export function Users({ days }: { days: PeriodDays }) {
    const load = useCallback(() => getUsersReport(days), [days])
    const { data, error } = useResource(load, 'Could not load the users report.')

    if (!data) {
        return error ? (
            <Banner>{error}</Banner>
        ) : (
            <Card>
                <LoadingRows />
            </Card>
        )
    }
    const { accounts: a, riders: r } = data

    return (
        <>
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="Accounts"
                    value={formatNumber(a.accounts)}
                    note={`${formatNumber(a.new_accounts)} new in this period`}
                />
                <StatTile
                    label="Riders"
                    value={formatNumber(r.riders)}
                    note={`${formatNumber(r.boardings)} boardings in this period`}
                />
                <StatTile
                    label="Came back"
                    value={formatNumber(r.repeat_riders)}
                    note={`Riders who boarded on 2+ days: ${share(r.repeat_riders, r.riders)}`}
                />
                <StatTile
                    label="First rides"
                    value={formatNumber(r.first_time_riders)}
                    note="People whose first ever boarding was in this period"
                />
            </div>

            <p className="text-on-surface-variant text-xs leading-relaxed">
                <strong>Riders</strong> are people who boarded with a card; MovIO doesn’t record app
                logins, so a boarding is the only proof someone used the service. Simulated trips
                are left out.
            </p>

            <div className="grid gap-4 xl:grid-cols-2">
                <Section title="New accounts per day">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        series={[
                            { key: 'new_accounts', label: 'New accounts', color: SERIES.first },
                        ]}
                    />
                </Section>
                <Section title="Riders per day" description="Different people who boarded.">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        series={[{ key: 'riders', label: 'Riders', color: SERIES.second }]}
                    />
                </Section>
            </div>

            <DailyFigures
                rows={data.daily}
                columns={[
                    {
                        header: 'New accounts',
                        cell: (row) => formatNumber(row.new_accounts),
                        number: true,
                    },
                    { header: 'Riders', cell: (row) => formatNumber(row.riders), number: true },
                ]}
            />

            <div className="grid items-start gap-4 xl:grid-cols-2">
                <Section
                    title="How far passengers have got"
                    description="All passenger accounts, all time (not only this period). Each step is counted on its own: a cash top-up can come before a card."
                >
                    <Progress progress={data.progress} />
                </Section>
                <Section
                    title="Accounts by kind"
                    description="As they are today. An admin is not counted as a passenger."
                >
                    <dl className="grid grid-cols-2 gap-x-4 gap-y-3 px-5 pb-5 text-sm">
                        <dt className="text-on-surface-variant">Passengers</dt>
                        <dd className="text-right font-mono">{formatNumber(a.passengers)}</dd>
                        <dt className="text-on-surface-variant">Drivers</dt>
                        <dd className="text-right font-mono">{formatNumber(a.drivers)}</dd>
                        <dt className="text-on-surface-variant">Transport desk staff</dt>
                        <dd className="text-right font-mono">
                            {formatNumber(a.transport_personnel)}
                        </dd>
                        <dt className="text-on-surface-variant">Dashboard admins</dt>
                        <dd className="text-right font-mono">{formatNumber(a.admins)}</dd>
                        <dt className="text-on-surface-variant">
                            Passengers with name and matric no.
                        </dt>
                        <dd className="text-right font-mono">
                            {share(a.profiles_complete, a.passengers)}
                        </dd>
                    </dl>
                </Section>
            </div>
        </>
    )
}
