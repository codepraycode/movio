import { useState } from 'react'
import { CircleSlash, Plus, Route } from 'lucide-react'
import { getRoutes, updateRoute, type RouteRecord } from '../lib/api'
import { RouteMap } from '../components/map/RouteMap'
import { RouteDialog } from '../components/RouteDialog'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Card, Page } from '../components/ui/Page'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { cn } from '../lib/cn'

export default function Routes() {
    const { data: routes, error, refresh } = useResource(getRoutes, 'Could not load routes.')
    const showSnackbar = useSnackbar()
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [editing, setEditing] = useState<RouteRecord | 'new' | null>(null)

    // The first route is shown until the admin picks another.
    const selected = routes?.find((r) => r.route_id === selectedId) ?? routes?.[0]

    async function toggleActive(route: RouteRecord) {
        try {
            await updateRoute(route.route_id, { is_active: !route.is_active })
            await refresh()
            showSnackbar(
                `“${route.route_name}” ${route.is_active ? 'deactivated' : 'reactivated'}.`
            )
        } catch {
            showSnackbar('Could not update that route. Try again.', 'error')
        }
    }

    return (
        <Page
            title="Routes"
            description="Campus routes and their stops, used when a driver starts a trip."
            action={
                <Button icon={Plus} onClick={() => setEditing('new')}>
                    New route
                </Button>
            }
        >
            {error && <Banner>{error}</Banner>}

            {!routes ? (
                !error && (
                    <Card>
                        <LoadingRows />
                    </Card>
                )
            ) : !selected ? (
                <Card>
                    <EmptyState icon={Route} title="No routes yet">
                        Add a route with at least two stops.
                    </EmptyState>
                </Card>
            ) : (
                <div className="grid items-start gap-4 lg:grid-cols-[minmax(0,1fr)_minmax(0,1.2fr)]">
                    <Card>
                        <ul className="divide-outline-variant divide-y">
                            {routes.map((route) => (
                                <li key={route.route_id}>
                                    <button
                                        type="button"
                                        aria-pressed={route === selected}
                                        onClick={() => setSelectedId(route.route_id)}
                                        className={cn(
                                            'hover:bg-surface-low flex w-full items-center justify-between gap-3 px-5 py-4 text-left focus-visible:-outline-offset-2',
                                            route === selected && 'bg-surface-low'
                                        )}
                                    >
                                        <span className="min-w-0">
                                            <span className="block truncate font-medium">
                                                {route.route_name}
                                            </span>
                                            <span className="text-on-surface-variant block text-xs">
                                                {route.stops.length} stops
                                            </span>
                                        </span>
                                        {!route.is_active && (
                                            <StatusChip tone="neutral" icon={CircleSlash}>
                                                Deactivated
                                            </StatusChip>
                                        )}
                                    </button>
                                </li>
                            ))}
                        </ul>
                    </Card>

                    <Card>
                        <div className="h-72">
                            <RouteMap
                                key={`${selected.route_id}${JSON.stringify(selected.stops)}`}
                                stops={selected.stops}
                            />
                        </div>
                        <div className="p-5">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                                <h2 className="text-base font-semibold">{selected.route_name}</h2>
                                <div className="flex">
                                    <Button
                                        size="sm"
                                        variant="text"
                                        onClick={() => setEditing(selected)}
                                    >
                                        Edit
                                    </Button>
                                    <Button
                                        size="sm"
                                        variant={selected.is_active ? 'dangerText' : 'text'}
                                        onClick={() => toggleActive(selected)}
                                    >
                                        {selected.is_active ? 'Deactivate' : 'Reactivate'}
                                    </Button>
                                </div>
                            </div>

                            {/* The route line: stops joined in travel order. */}
                            <ol className="mt-4">
                                {selected.stops.map((stop, i) => (
                                    <li key={i} className="relative flex gap-3 pb-4 last:pb-0">
                                        {i < selected.stops.length - 1 && (
                                            <span
                                                className="bg-primary/40 absolute top-5 bottom-0 left-[11px] w-0.5"
                                                aria-hidden="true"
                                            />
                                        )}
                                        <span className="border-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[11px]">
                                            {i + 1}
                                        </span>
                                        <span className="flex min-w-0 flex-1 flex-wrap justify-between gap-x-4">
                                            <span>{stop.name}</span>
                                            <span className="text-on-surface-variant font-mono text-xs leading-6">
                                                {stop.lat}, {stop.lng}
                                            </span>
                                        </span>
                                    </li>
                                ))}
                            </ol>
                            <p className="text-on-surface-variant mt-4 text-xs">
                                Straight lines on the map show stop order, not the road taken.
                            </p>
                        </div>
                    </Card>
                </div>
            )}

            {editing && (
                <RouteDialog
                    route={editing === 'new' ? null : editing}
                    onClose={() => setEditing(null)}
                    onSaved={async (message) => {
                        setEditing(null)
                        showSnackbar(message)
                        await refresh()
                    }}
                />
            )}
        </Page>
    )
}
