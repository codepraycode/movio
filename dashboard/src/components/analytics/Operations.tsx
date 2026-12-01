import { useCallback } from 'react'
import { getOperationsReport, type PeriodDays, type TripGroup } from '../../lib/api'
import { Bars } from '../charts/Bars'
import { SERIES } from '../charts/series'
import { Banner } from '../ui/Banner'
import { DataTable, type Column } from '../ui/DataTable'
import { Card } from '../ui/Page'
import { Section } from '../ui/Section'
import { LoadingRows } from '../ui/States'
import { StatTile } from '../ui/StatTile'
import { DailyFigures } from './DailyFigures'
import { useResource } from '../../hooks/useResource'
import { formatDay, formatMinutes, formatNumber } from '../../lib/format'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'

const GROUP_COLUMNS: Column<TripGroup>[] = [
    { header: 'Trips', cell: (g) => formatNumber(g.trips), number: true },
    { header: 'Boardings', cell: (g) => formatNumber(g.boardings), number: true },
    { header: 'Distance (km)', cell: (g) => formatNumber(g.distance_km, 1), number: true },
    { header: 'Hours on trips', cell: (g) => formatNumber(g.hours, 1), number: true },
]

const hourLabel = (hour: string) => `${hour.padStart(2, '0')}:00`

export function Operations({ days }: { days: PeriodDays }) {
    const load = useCallback(() => getOperationsReport(days), [days])
    const { data, error } = useResource(load, 'Could not load the operations report.')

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
            <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
                <StatTile
                    label="Trips"
                    value={formatNumber(t.trips)}
                    note={`${t.trips_ongoing} ongoing now`}
                />
                <StatTile
                    label="Boardings"
                    value={formatNumber(t.boardings)}
                    note={`by ${formatNumber(t.riders)} ${t.riders === 1 ? 'rider' : 'riders'}`}
                />
                <StatTile
                    label="Distance tracked"
                    value={`${formatNumber(t.distance_km, 1)} km`}
                    note={`GPS on ${t.trips_with_gps} of ${t.trips} trips`}
                />
                <StatTile
                    label="Average trip"
                    value={t.avg_trip_minutes === null ? '—' : formatMinutes(t.avg_trip_minutes)}
                    note="Ended trips"
                />
                <StatTile
                    label="Boardings per trip"
                    value={
                        t.avg_boardings_per_trip === null
                            ? '—'
                            : formatNumber(t.avg_boardings_per_trip, 1)
                    }
                    note="Ended trips"
                />
                <StatTile
                    label="Seats filled at peak"
                    value={
                        t.avg_peak_seat_share === null
                            ? '—'
                            : `${formatNumber(t.avg_peak_seat_share * 100)}%`
                    }
                    note="Average of ended trips"
                />
                <StatTile
                    label="Empty trips"
                    value={formatNumber(t.empty_trips)}
                    note={`of ${t.ended_trips} ended: nobody boarded`}
                />
                <StatTile
                    label="Open complaints"
                    value={formatNumber(data.complaints.open)}
                    note={`${data.complaints.under_review} under review · ${data.complaints.resolved} resolved`}
                />
            </div>

            <div className="grid gap-4 xl:grid-cols-2">
                <Section title="Boardings per day">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        series={[{ key: 'boardings', label: 'Boardings', color: SERIES.first }]}
                    />
                </Section>
                <Section title="Trips per day">
                    <Bars
                        data={data.daily}
                        x="day"
                        formatX={formatDay}
                        series={[{ key: 'trips', label: 'Trips', color: SERIES.first }]}
                    />
                </Section>
            </div>

            <DailyFigures
                rows={data.daily}
                columns={[
                    { header: 'Trips', cell: (r) => formatNumber(r.trips), number: true },
                    { header: 'Boardings', cell: (r) => formatNumber(r.boardings), number: true },
                ]}
            />

            <Section
                title="When people board"
                description="Boardings by hour of the day, Nigerian time. Use it to place vehicles at the busy hours."
            >
                <Bars
                    data={data.hourly}
                    x="hour"
                    formatX={hourLabel}
                    series={[{ key: 'boardings', label: 'Boardings', color: SERIES.first }]}
                />
            </Section>

            <Section title="By route" flush>
                <DataTable
                    rows={data.by_route}
                    rowKey={(r) => r.route_name}
                    empty="No trips in this period."
                    columns={[{ header: 'Route', cell: (r) => r.route_name }, ...GROUP_COLUMNS]}
                />
            </Section>

            <Section title="By vehicle" flush>
                <DataTable
                    rows={data.by_vehicle}
                    rowKey={(r) => r.plate_number}
                    empty="No trips in this period."
                    columns={[
                        {
                            header: 'Vehicle',
                            cell: (r) => (
                                <>
                                    <span className="font-mono">{r.plate_number}</span>
                                    <span className="text-on-surface-variant ml-2 text-xs">
                                        {VEHICLE_TYPE_LABEL[r.vehicle_type]}
                                    </span>
                                </>
                            ),
                        },
                        ...GROUP_COLUMNS,
                    ]}
                />
            </Section>
        </>
    )
}
