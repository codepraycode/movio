import { useCallback, useState, type ReactNode } from 'react'
import { Pencil } from 'lucide-react'
import { getSustainabilityReport, type PeriodDays, type SustainabilityReport } from '../lib/api'
import { DailyFigures } from '../components/analytics/DailyFigures'
import { Bars } from '../components/charts/Bars'
import { SERIES } from '../components/charts/series'
import { AssumptionsDialog } from '../components/sustainability/AssumptionsDialog'
import { Goals } from '../components/sustainability/Goals'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { DataTable } from '../components/ui/DataTable'
import { Card, Page } from '../components/ui/Page'
import { PeriodPicker } from '../components/ui/PeriodPicker'
import { Section } from '../components/ui/Section'
import { LoadingRows } from '../components/ui/States'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { formatDay, formatNumber } from '../lib/format'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'

const FUEL_LABEL = { petrol: 'Petrol', diesel: 'Diesel' }
const optional = (value: number | null, digits = 1) =>
    value === null ? '—' : formatNumber(value, digits)

export default function Sustainability() {
    const [days, setDays] = useState<PeriodDays>('all')
    const load = useCallback(() => getSustainabilityReport(days), [days])
    const { data, error, refresh } = useResource(load, 'Could not load the sustainability report.')
    const showSnackbar = useSnackbar()
    const [editing, setEditing] = useState(false)

    return (
        <Page
            title="Sustainability"
            description="What MovIO measures, and what can honestly be estimated from it."
            action={<PeriodPicker value={days} onChange={setDays} />}
        >
            {error && <Banner>{error}</Banner>}
            {!data ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : (
                <>
                    <Estimates data={data} onEdit={() => setEditing(true)} />

                    <h2 className="pt-2 text-base font-semibold">Measured, goal by goal</h2>
                    <Goals measured={data.measured} />
                    <p className="text-on-surface-variant text-xs">
                        These figures measure activity. MovIO doesn’t measure lateness or
                        attendance, so it can’t yet show how the baseline has changed.
                    </p>

                    <div className="grid gap-4 xl:grid-cols-2">
                        <Section title="Rides per day">
                            <Bars
                                data={data.daily}
                                x="day"
                                formatX={formatDay}
                                series={[{ key: 'boardings', label: 'Rides', color: SERIES.first }]}
                            />
                        </Section>
                        <Section title="Distance tracked per day (km)">
                            <Bars
                                data={data.daily}
                                x="day"
                                formatX={formatDay}
                                formatValue={(v) => formatNumber(v, 1)}
                                series={[
                                    {
                                        key: 'distance_km',
                                        label: 'Kilometres',
                                        color: SERIES.first,
                                    },
                                ]}
                            />
                        </Section>
                    </div>
                    <DailyFigures
                        rows={data.daily}
                        columns={[
                            {
                                header: 'Rides',
                                cell: (r) => formatNumber(r.boardings),
                                number: true,
                            },
                            {
                                header: 'Distance (km)',
                                cell: (r) => formatNumber(r.distance_km, 2),
                                number: true,
                            },
                        ]}
                    />

                    <Section
                        title="Fleet fuel and CO₂ (estimate)"
                        description="Distance is measured by GPS. Fuel and CO₂ follow from the figures below."
                        flush
                    >
                        <DataTable
                            rows={data.fleet}
                            rowKey={(r) => r.vehicle_type}
                            empty="No trips in this period."
                            columns={[
                                {
                                    header: 'Vehicle',
                                    cell: (r) => VEHICLE_TYPE_LABEL[r.vehicle_type],
                                },
                                {
                                    header: 'Rides',
                                    cell: (r) => formatNumber(r.boardings),
                                    number: true,
                                },
                                {
                                    header: 'km',
                                    cell: (r) => formatNumber(r.distance_km, 1),
                                    number: true,
                                },
                                {
                                    header: 'Fuel',
                                    cell: (r) => (r.fuel ? FUEL_LABEL[r.fuel] : '—'),
                                },
                                {
                                    header: 'L / 100 km',
                                    cell: (r) => optional(r.litres_per_100km),
                                    number: true,
                                },
                                { header: 'Litres', cell: (r) => optional(r.litres), number: true },
                                { header: 'CO₂ kg', cell: (r) => optional(r.co2_kg), number: true },
                                {
                                    header: 'g CO₂ per ride',
                                    cell: (r) =>
                                        optional(
                                            r.co2_kg === null || r.boardings === 0
                                                ? null
                                                : (r.co2_kg * 1000) / r.boardings,
                                            0
                                        ),
                                    number: true,
                                },
                            ]}
                        />
                    </Section>

                    <Method data={data} />
                </>
            )}

            {editing && data && (
                <AssumptionsDialog
                    current={data.assumptions}
                    onClose={() => setEditing(false)}
                    onSaved={async (message) => {
                        setEditing(false)
                        showSnackbar(message)
                        await refresh()
                    }}
                />
            )}
        </Page>
    )
}

function Estimates({ data, onEdit }: { data: SustainabilityReport; onEdit: () => void }) {
    const { saved, fleet_total: fleet, assumptions: a } = data
    return (
        <Section
            title="Fuel and carbon"
            description={
                a.source_note
                    ? `Source of the figures: ${a.source_note}`
                    : 'No source recorded for the figures yet.'
            }
            action={
                <Button size="sm" variant="tonal" icon={Pencil} onClick={onEdit}>
                    Edit figures
                </Button>
            }
        >
            <div className="grid gap-5 sm:grid-cols-2 xl:grid-cols-4">
                <Estimate
                    label="Fuel saved by shared rides"
                    value={saved.litres}
                    unit="litres"
                    missing="Needs litres saved per ride."
                />
                <Estimate
                    label="CO₂ avoided"
                    value={saved.co2_kg}
                    unit="kg"
                    missing="Needs litres saved per ride and which fuel."
                />
                <Estimate
                    label="Fuel burned by the fleet"
                    value={fleet?.litres ?? null}
                    unit="litres"
                    missing="Needs fuel figures for every vehicle type that ran."
                />
                <Estimate
                    label="CO₂ from the fleet"
                    value={fleet?.co2_kg ?? null}
                    unit="kg"
                    missing="Needs fuel figures for every vehicle type that ran."
                />
            </div>
        </Section>
    )
}

function Estimate({
    label,
    value,
    unit,
    missing,
}: {
    label: string
    value: number | null
    unit: string
    missing: ReactNode
}) {
    return (
        <div className="min-w-0">
            <p className="text-on-surface-variant text-[13px]">{label}</p>
            {value === null ? (
                <>
                    <p className="mt-1 text-lg font-semibold">Not calculated</p>
                    <p className="text-on-surface-variant mt-1 text-xs">{missing}</p>
                </>
            ) : (
                <>
                    <p className="text-primary mt-1 text-3xl font-semibold break-words">
                        {formatNumber(value, 1)}
                        <span className="ml-1.5 text-base font-medium">{unit}</span>
                    </p>
                    <span className="mt-1.5 inline-block">
                        <StatusChip tone="warning">Estimate</StatusChip>
                    </span>
                </>
            )}
        </div>
    )
}

// The whole method on screen, so every number can be checked by hand.
function Method({ data }: { data: SustainabilityReport }) {
    const { assumptions: a, co2_factors: factors } = data
    return (
        <Section title="How this is worked out">
            <ul className="list-disc space-y-1.5 pl-5 leading-relaxed">
                <li>
                    <strong>Fuel saved</strong> = rides ({formatNumber(data.measured.boardings)}) ×
                    litres saved per ride ({a.litres_saved_per_ride ?? 'not set'}). The per-ride
                    figure is an assumption, not a measurement.
                </li>
                <li>
                    <strong>Fleet fuel</strong> = GPS distance × litres per 100 km ÷ 100.
                </li>
                <li>
                    <strong>CO₂</strong> = litres × {formatNumber(factors.petrol, 3)} kg for petrol,
                    or {formatNumber(factors.diesel, 3)} kg for diesel (tailpipe only). Source:{' '}
                    <a
                        href={factors.source.url}
                        target="_blank"
                        rel="noreferrer"
                        className="text-primary underline"
                    >
                        {factors.source.name}
                    </a>
                    .
                </li>
                <li>
                    <strong>GPS distance</strong> adds up the steps between positions. Steps under
                    10 m (receiver drift) and impossibly fast jumps are left out, so it reads
                    slightly low. It covers trips only, not driving between them.
                </li>
            </ul>
        </Section>
    )
}
