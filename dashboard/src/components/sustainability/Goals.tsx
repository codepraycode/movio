import type { ReactNode } from 'react'
import { BookOpen, Building2, Factory, type LucideIcon } from 'lucide-react'
import type { SustainabilityReport } from '../../lib/api'
import { Card } from '../ui/Page'
import { formatNumber } from '../../lib/format'

// Baseline figures: the project's own survey of 104 students, June 2026.
export function Goals({ measured: m }: { measured: SustainabilityReport['measured'] }) {
    const share = (value: number | null) => (value === null ? '—' : `${formatNumber(value * 100)}%`)

    return (
        <div className="grid gap-4 lg:grid-cols-3">
            <Goal
                number={4}
                name="Quality Education"
                aim="Getting to class"
                icon={BookOpen}
                figures={[
                    ['Rides taken', formatNumber(m.boardings)],
                    ['Riders', formatNumber(m.riders)],
                    ['Trips run', formatNumber(m.trips)],
                ]}
            >
                81% had been late to a lecture or missed one.
            </Goal>
            <Goal
                number={9}
                name="Industry, Innovation and Infrastructure"
                aim="Digital transport in place"
                icon={Factory}
                figures={[
                    ['TapTrace units registered', formatNumber(m.units_registered)],
                    ['Trips tracked by GPS', `${m.trips_with_gps} of ${m.trips}`],
                    ['Positions received', formatNumber(m.positions)],
                ]}
            >
                70% rarely or never knew when the next shuttle would come.
            </Goal>
            <Goal
                number={11}
                name="Sustainable Cities and Communities"
                aim="Shared, orderly travel"
                icon={Building2}
                figures={[
                    ['Distance tracked', `${formatNumber(m.distance_km, 1)} km`],
                    ['Seats filled at peak', share(m.avg_peak_seat_share)],
                    ['Empty trips', `${m.empty_trips} of ${m.ended_trips}`],
                ]}
            >
                78% used shuttles as their main way around, and 89% had overpaid for lack of change.
            </Goal>
        </div>
    )
}

function Goal({
    number,
    name,
    aim,
    icon: Icon,
    figures,
    children,
}: {
    number: number
    name: string
    aim: string
    icon: LucideIcon
    figures: [label: string, value: string][]
    children: ReactNode // the baseline
}) {
    return (
        <Card className="flex flex-col p-5">
            <div className="flex items-start gap-3">
                <span className="bg-primary-container text-on-primary-container flex h-10 w-10 shrink-0 items-center justify-center rounded-full">
                    <Icon className="h-5 w-5" aria-hidden="true" />
                </span>
                <div>
                    <p className="text-on-surface-variant text-xs">
                        SDG {number} · {name}
                    </p>
                    <h3 className="text-base font-semibold">{aim}</h3>
                </div>
            </div>
            <dl className="my-4 space-y-2">
                {figures.map(([label, value]) => (
                    <div key={label} className="flex items-baseline justify-between gap-3">
                        <dt className="text-on-surface-variant">{label}</dt>
                        <dd className="text-lg font-semibold">{value}</dd>
                    </div>
                ))}
            </dl>
            <p className="border-outline-variant text-on-surface-variant mt-auto border-t pt-3 text-xs leading-relaxed">
                <strong>Before MovIO</strong> (survey of 104 students, June 2026): {children}
            </p>
        </Card>
    )
}
