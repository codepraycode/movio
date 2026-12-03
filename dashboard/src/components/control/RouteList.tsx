import { CircleSlash, Plus, Route } from 'lucide-react'
import type { RouteRecord, TripRow } from '../../lib/api'
import { Button } from '../ui/Button'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { EmptyState, LoadingRows } from '../ui/States'
import { StatusChip } from '../ui/StatusChip'

export function RouteList({
    routes,
    trips,
    onSelect,
    onNew,
}: {
    routes: RouteRecord[] | null
    trips: TripRow[]
    onSelect: (routeId: string) => void
    onNew: () => void
}) {
    const verb = useMediaQuery('(pointer: coarse)') ? 'Tap' : 'Click'
    return (
        <>
            <div className="border-outline-variant flex items-center justify-between gap-3 border-b px-5 py-3">
                <p className="text-on-surface-variant text-xs">
                    {verb} a route here or its line on the map.
                </p>
                <Button size="sm" icon={Plus} onClick={onNew}>
                    New route
                </Button>
            </div>

            {!routes ? (
                <LoadingRows />
            ) : routes.length === 0 ? (
                <EmptyState icon={Route} title="No routes yet">
                    Draw the first one: drop a pin for the origin and the destination.
                </EmptyState>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {routes.map((route) => {
                        const origin = route.stops[0]
                        const destination = route.stops[route.stops.length - 1]
                        const stops = route.stops.length - 2
                        const running = trips.filter(
                            (t) => t.status === 'active' && t.route_id === route.route_id
                        ).length
                        return (
                            <li key={route.route_id}>
                                <button
                                    type="button"
                                    onClick={() => onSelect(route.route_id)}
                                    className="hover:bg-surface-low block w-full px-5 py-3.5 text-left focus-visible:-outline-offset-2"
                                >
                                    <span className="flex items-center justify-between gap-3">
                                        <span className="truncate font-medium">
                                            {route.route_name}
                                        </span>
                                        {!route.is_active && (
                                            <StatusChip tone="neutral" icon={CircleSlash}>
                                                Deactivated
                                            </StatusChip>
                                        )}
                                    </span>
                                    <span className="block truncate text-[13px]">
                                        {origin.name} → {destination.name}
                                    </span>
                                    <span className="text-on-surface-variant block text-xs">
                                        {stops === 0
                                            ? 'No stops between'
                                            : `${stops} ${stops === 1 ? 'stop' : 'stops'} between`}
                                        {running > 0 && ` · ${running} ongoing`}
                                    </span>
                                </button>
                            </li>
                        )
                    })}
                </ul>
            )}
        </>
    )
}
