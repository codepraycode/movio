import { useCallback, useState } from 'react'
import { BarChart3 } from 'lucide-react'
import { getRidershipReport, type RidershipGroupBy, type RidershipRow } from '../lib/api'
import { RidershipChart } from '../components/RidershipChart'
import { Banner } from '../components/ui/Banner'
import { Card, Page } from '../components/ui/Page'
import { Segmented } from '../components/ui/Segmented'
import { StatTile } from '../components/ui/StatTile'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { useResource } from '../hooks/useResource'

const GROUPS: Record<RidershipGroupBy, { label: string; column: string; busiest: string }> = {
    route: { label: 'By route', column: 'Route', busiest: 'Busiest route' },
    vehicle: { label: 'By vehicle', column: 'Vehicle', busiest: 'Busiest vehicle' },
    day: { label: 'By day', column: 'Day', busiest: 'Busiest day' },
}

// The API sends days as "2026-11-12".
const formatDay = (day: string) =>
    new Date(day).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })

function labelOf(row: RidershipRow, groupBy: RidershipGroupBy): string {
    if (groupBy === 'route') return row.route_name ?? 'Unknown route'
    if (groupBy === 'vehicle') return row.plate_number ?? 'Unknown vehicle'
    return row.day ? formatDay(row.day) : 'Unknown day'
}

export default function RidershipReport() {
    const [groupBy, setGroupBy] = useState<RidershipGroupBy>('route')
    const load = useCallback(() => getRidershipReport(groupBy), [groupBy])
    const { data, error } = useResource(load, 'Could not load the ridership report.')

    const rows = data?.map((row) => ({
        name: labelOf(row, groupBy),
        boardings: row.boarding_count,
    }))
    const total = rows?.reduce((sum, row) => sum + row.boardings, 0)
    const busiest = rows?.length
        ? rows.reduce((best, row) => (row.boardings > best.boardings ? row : best))
        : null
    const group = GROUPS[groupBy]

    return (
        <Page title="Ridership" description="Boarding counts across the system, all time.">
            <Segmented
                label="Group the report"
                value={groupBy}
                onChange={setGroupBy}
                options={(Object.keys(GROUPS) as RidershipGroupBy[]).map((value) => ({
                    value,
                    label: GROUPS[value].label,
                }))}
            />

            {error && <Banner>{error}</Banner>}

            {!rows ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : rows.length === 0 ? (
                <Card>
                    <EmptyState icon={BarChart3} title="No boarding data yet">
                        Figures appear after the first card is tapped on a trip.
                    </EmptyState>
                </Card>
            ) : (
                <>
                    <div className="grid gap-4 sm:grid-cols-2">
                        <StatTile label="Total boardings" value={total?.toLocaleString()} />
                        {busiest && (
                            <StatTile
                                label={group.busiest}
                                value={busiest.name}
                                note={`${busiest.boardings.toLocaleString()} boardings`}
                            />
                        )}
                    </div>

                    {/* Table first: planning decisions need exact numbers. */}
                    <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.4fr)]">
                        <Card>
                            <div className="max-h-96 overflow-auto">
                                <table className="data-table">
                                    <thead>
                                        <tr>
                                            <th>{group.column}</th>
                                            <th className="!text-right">Boardings</th>
                                        </tr>
                                    </thead>
                                    <tbody>
                                        {rows.map((row) => (
                                            <tr key={row.name}>
                                                <td>{row.name}</td>
                                                <td className="text-right font-mono tabular-nums">
                                                    {row.boardings.toLocaleString()}
                                                </td>
                                            </tr>
                                        ))}
                                    </tbody>
                                </table>
                            </div>
                        </Card>

                        {/* A single bar compares nothing; the tiles already say it. */}
                        {rows.length > 1 && (
                            <Card className="p-4">
                                <h2 className="mb-2 font-semibold">
                                    Boardings {group.label.toLowerCase()}
                                </h2>
                                <RidershipChart rows={rows} byDay={groupBy === 'day'} />
                            </Card>
                        )}
                    </div>
                </>
            )}
        </Page>
    )
}
