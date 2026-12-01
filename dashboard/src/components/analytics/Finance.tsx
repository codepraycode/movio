import { useCallback } from 'react'
import { getFinanceReport, type PeriodDays } from '../../lib/api'
import { Bars } from '../charts/Bars'
import { SERIES } from '../charts/series'
import { Banner } from '../ui/Banner'
import { DataTable } from '../ui/DataTable'
import { Card } from '../ui/Page'
import { Section } from '../ui/Section'
import { LoadingRows } from '../ui/States'
import { StatTile } from '../ui/StatTile'
import { DailyFigures } from './DailyFigures'
import { useResource } from '../../hooks/useResource'
import { formatDay, formatNaira, formatNumber } from '../../lib/format'

export function Finance({ days }: { days: PeriodDays }) {
    const load = useCallback(() => getFinanceReport(days), [days])
    const { data, error } = useResource(load, 'Could not load the financial report.')

    if (!data) {
        return error ? (
            <Banner>{error}</Banner>
        ) : (
            <Card>
                <LoadingRows />
            </Card>
        )
    }
    const t = data.totals

    return (
        <>
            {data.paystack_mode === 'test' && (
                <Banner tone="warning">
                    Online payments are in Paystack test mode, so online amounts are not real money.
                </Banner>
            )}
            {data.paystack_mode === 'not_configured' && (
                <Banner tone="info">
                    Online payments aren’t set up on this server. Only cash top-ups can happen.
                </Banner>
            )}

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="Money received"
                    value={formatNaira(t.received_naira)}
                    note={`Cash ${formatNaira(t.cash_naira)} · online ${formatNaira(t.online_naira)}`}
                />
                <StatTile
                    label="Value of rides taken"
                    value={formatNaira(t.ride_value_naira)}
                    note={`${formatNumber(t.rides)} paid boardings`}
                />
                <StatTile
                    label="Credit not yet used"
                    value={formatNaira(t.outstanding_value_naira)}
                    note={`${formatNumber(t.outstanding_credits)} credits today, at ${formatNaira(data.fare_naira)}`}
                />
                <StatTile
                    label="Paying accounts"
                    value={formatNumber(t.paying_accounts)}
                    note={`${formatNumber(t.credits_sold)} credits in ${formatNumber(t.top_ups)} top-ups`}
                />
            </div>

            <p className="text-on-surface-variant text-xs leading-relaxed">
                <strong>Money received</strong> is what people paid in.{' '}
                <strong>Value of rides taken</strong> is credit spent on boardings.{' '}
                <strong>Credit not yet used</strong> is paid for and still owed in rides.
                {t.valued_at_todays_fare > 0 &&
                    ` Older records with no amount, valued at today's fare: ${t.valued_at_todays_fare}.`}
            </p>

            <div className="grid gap-4 xl:grid-cols-2">
                <Section title="Money received per day">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        formatValue={formatNaira}
                        series={[
                            { key: 'cash_naira', label: 'Cash at the desk', color: SERIES.first },
                            { key: 'online_naira', label: 'Online', color: SERIES.second },
                        ]}
                    />
                </Section>
                <Section title="Value of rides taken per day">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        formatValue={formatNaira}
                        series={[
                            { key: 'ride_value_naira', label: 'Ride value', color: SERIES.first },
                        ]}
                    />
                </Section>
            </div>

            <DailyFigures
                rows={data.daily}
                columns={[
                    { header: 'Cash', cell: (r) => formatNaira(r.cash_naira), number: true },
                    { header: 'Online', cell: (r) => formatNaira(r.online_naira), number: true },
                    {
                        header: 'Ride value',
                        cell: (r) => formatNaira(r.ride_value_naira),
                        number: true,
                    },
                ]}
            />

            <div className="grid items-start gap-4 xl:grid-cols-2">
                <Section title="Ride value by route" flush>
                    <DataTable
                        rows={data.by_route}
                        rowKey={(r) => r.route_name}
                        empty="No paid boardings in this period."
                        columns={[
                            { header: 'Route', cell: (r) => r.route_name },
                            { header: 'Rides', cell: (r) => formatNumber(r.rides), number: true },
                            {
                                header: 'Value',
                                cell: (r) => formatNaira(r.value_naira),
                                number: true,
                            },
                        ]}
                    />
                </Section>
                <Section
                    title="Cash taken at the desk"
                    description="What each staff member should be able to hand over."
                    flush
                >
                    <DataTable
                        rows={data.cash_by_staff}
                        rowKey={(r) => r.staff_name}
                        empty="No cash top-ups in this period."
                        columns={[
                            { header: 'Staff', cell: (r) => r.staff_name },
                            {
                                header: 'Top-ups',
                                cell: (r) => formatNumber(r.top_ups),
                                number: true,
                            },
                            {
                                header: 'Credits',
                                cell: (r) => formatNumber(r.credits),
                                number: true,
                            },
                            {
                                header: 'Cash',
                                cell: (r) => formatNaira(r.value_naira),
                                number: true,
                            },
                        ]}
                    />
                </Section>
            </div>
        </>
    )
}
