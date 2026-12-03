import { CircleSlash, Pencil } from 'lucide-react'
import { updateRoute, type RouteRecord, type TripRow } from '../../lib/api'
import { Button } from '../ui/Button'
import { StatusChip } from '../ui/StatusChip'
import { PanelHeader } from './PanelHeader'
import { StopLine } from './StopLine'
import { useSnackbar } from '../../hooks/useSnackbar'
import { formatDateTime } from '../../lib/format'
import { TRIP_STATUS } from '../../lib/trip'

export function RouteDetail({
    route,
    trips,
    onBack,
    onEdit,
    onChanged,
    onSelectTrip,
}: {
    route: RouteRecord
    trips: TripRow[]
    onBack: () => void
    onEdit: () => void
    onChanged: () => Promise<void>
    onSelectTrip: (tripId: string) => void
}) {
    const showSnackbar = useSnackbar()
    const onRoute = trips.filter((t) => t.route_id === route.route_id)

    async function toggleActive() {
        try {
            await updateRoute(route.route_id, { is_active: !route.is_active })
            await onChanged()
            showSnackbar(
                `“${route.route_name}” ${route.is_active ? 'deactivated' : 'reactivated'}.`
            )
        } catch {
            showSnackbar('Could not update that route. Try again.', 'error')
        }
    }

    return (
        <>
            <PanelHeader title={route.route_name} subtitle="Route" onBack={onBack}>
                {!route.is_active && (
                    <StatusChip tone="neutral" icon={CircleSlash}>
                        Deactivated
                    </StatusChip>
                )}
            </PanelHeader>

            <div className="border-outline-variant border-b px-5 py-4">
                <StopLine stops={route.stops} coordinates />
                <p className="text-on-surface-variant mt-3 text-xs">
                    {route.path
                        ? 'The line on the map follows the road drawn for this route.'
                        : 'No road line drawn yet: straight lines on the map show the order of stops, not the road taken. Edit the route to draw it.'}
                </p>
                <div className="mt-3 flex gap-2">
                    <Button size="sm" variant="tonal" icon={Pencil} onClick={onEdit}>
                        Edit route
                    </Button>
                    <Button
                        size="sm"
                        variant={route.is_active ? 'dangerText' : 'text'}
                        onClick={toggleActive}
                    >
                        {route.is_active ? 'Deactivate' : 'Reactivate'}
                    </Button>
                </div>
            </div>

            <h3 className="text-on-surface-variant px-5 pt-4 pb-1 text-xs font-semibold">
                Recent trips on this route
            </h3>
            {onRoute.length === 0 ? (
                <p className="text-on-surface-variant px-5 py-2">None yet.</p>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {onRoute.slice(0, 15).map((trip) => (
                        <li key={trip.trip_id}>
                            <button
                                type="button"
                                onClick={() => onSelectTrip(trip.trip_id)}
                                className="hover:bg-surface-low flex w-full items-baseline justify-between gap-3 px-5 py-2.5 text-left focus-visible:-outline-offset-2"
                            >
                                <span className="font-mono">{trip.plate_number}</span>
                                <span className="text-on-surface-variant text-xs">
                                    {TRIP_STATUS[trip.status].label} ·{' '}
                                    {formatDateTime(trip.start_time)}
                                </span>
                            </button>
                        </li>
                    ))}
                </ul>
            )}
        </>
    )
}
