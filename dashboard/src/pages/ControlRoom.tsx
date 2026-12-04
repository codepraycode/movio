import { useCallback, useMemo, useRef, useEffect, useState, type CSSProperties } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Maximize, PanelRightClose, PanelRightOpen } from 'lucide-react'
import type { LatLngTuple } from 'leaflet'
import {
    getComplaints,
    getFleet,
    getRoutes,
    getTripDetail,
    isReplayTripId,
    getTrips,
    type ActiveTrip,
    type TripDetail as Trip,
} from '../lib/api'
import { ControlMap } from '../components/map/ControlMap'
import { FleetList } from '../components/control/FleetList'
import { ComplaintList } from '../components/control/ComplaintList'
import { RouteDetail } from '../components/control/RouteDetail'
import { RouteEditor } from '../components/control/RouteEditor'
import { pointTitle } from '../components/control/point-title'
import { RouteList } from '../components/control/RouteList'
import { PanelSheetFrame, SheetHandle } from '../components/control/PanelSheet'
import { SNAP_HEIGHT, type Snap } from '../components/control/sheet-snap'
import { TripDetail } from '../components/control/TripDetail'
import { ReplayDetail } from '../components/control/ReplayDetail'
import { TripList } from '../components/control/TripList'
import { Banner } from '../components/ui/Banner'
import { IconButton } from '../components/ui/Button'
import { Tabs } from '../components/ui/Tabs'
import { useAutoRefresh } from '../hooks/useAutoRefresh'
import { useDeviceHealth } from '../hooks/useDeviceHealth'
import { useIsLgUp, useMediaQuery } from '../hooks/useMediaQuery'
import { useFleet } from '../hooks/useFleet'
import { useNow } from '../hooks/useNow'
import { useResource } from '../hooks/useResource'
import { bendsOf, lineOf, positionOf, useRouteDraft } from '../hooks/useRouteDraft'
import { useSnackbar } from '../hooks/useSnackbar'

type View = 'vehicles' | 'trips' | 'routes' | 'complaints'

const LIST_REFRESH_MS = 10_000
const COMPLAINTS_REFRESH_MS = 30_000

// The path from the last full load, extended by the newest live position.
function pathWith(trip: Trip, live: ActiveTrip | undefined) {
    const last = trip.path[trip.path.length - 1]
    const { latitude, longitude, last_location_at: at } = live ?? {}
    if (latitude == null || longitude == null || !at) return trip.path
    if (last && Date.parse(last.recorded_at) >= Date.parse(at)) return trip.path
    return [...trip.path, { latitude, longitude, recorded_at: at }]
}

export default function ControlRoom() {
    const fleet = useFleet()
    const live = fleet.trips ?? []
    const now = useNow()
    const showSnackbar = useSnackbar()
    const editor = useRouteDraft()

    // What is open in the panel lives in the address, so it can be linked to.
    const [params, setParams] = useSearchParams()
    const raw = params.get('view')
    const view: View =
        raw === 'vehicles' || raw === 'routes' || raw === 'complaints' ? raw : 'trips'
    const tripId = view === 'trips' ? params.get('trip') : null
    const routeId = view === 'routes' ? params.get('route') : null

    // The right panel can be hidden to give the map the whole width. Picking
    // something in the panel's lists, or on the map, brings it back.
    const [panelOpen, setPanelOpen] = useState(true)
    const [showAllRequest, setShowAllRequest] = useState(0)

    // Phones: the panel is a bottom sheet over the map, at one of three heights. While
    // it is dragged, `dragHeight` is where the finger has it.
    const isLg = useIsLgUp()
    const touch = useMediaQuery('(pointer: coarse)')
    const rootRef = useRef<HTMLDivElement>(null)
    const [snap, setSnap] = useState<Snap>('half')
    const [dragHeight, setDragHeight] = useState<number | null>(null)

    const open = (next: View, selection?: { trip?: string; route?: string }) => {
        editor.close()
        setPanelOpen(true)
        // Picking something puts the sheet at half height, so the map above still shows
        // where it is. Only changing the list leaves a raised sheet as it is.
        if (selection) setSnap('half')
        else if (snap === 'peek') setSnap('half')
        setParams({ view: next, ...selection })
    }
    const openTrip = (id: string) => open('trips', { trip: id })

    const units = useResource(getFleet, 'Could not load vehicles.')
    const trips = useResource(getTrips, 'Could not load trips.')
    const routes = useResource(getRoutes, 'Could not load routes.')
    const complaints = useResource(loadComplaints, 'Could not load complaints.')
    // A replay of a recorded trip has no trip row to load: it gets its own small panel.
    const selectedReplay = tripId ? isReplayTripId(tripId) : false
    const detail = useResource(
        useCallback(
            () => (tripId && !selectedReplay ? getTripDetail(tripId) : Promise.resolve(null)),
            [tripId, selectedReplay]
        ),
        'Could not load that trip.'
    )
    useAutoRefresh(units.refresh, LIST_REFRESH_MS)
    useDeviceHealth(units.refresh)
    useAutoRefresh(trips.refresh, LIST_REFRESH_MS)
    useAutoRefresh(complaints.refresh, COMPLAINTS_REFRESH_MS)
    useAutoRefresh(detail.refresh, detail.data?.status === 'active' ? LIST_REFRESH_MS : null)

    // The live feed knows about a new or ended trip before the next poll does.
    const refreshTrips = trips.refresh
    const refreshUnits = units.refresh
    const ongoingIds = live
        .map((t) => t.trip_id)
        .sort()
        .join()
    const seen = useRef(ongoingIds)
    useEffect(() => {
        if (seen.current === ongoingIds) return
        seen.current = ongoingIds
        refreshTrips()
        refreshUnits() // a unit goes On trip / Ready with its trip
    }, [ongoingIds, refreshTrips, refreshUnits])

    const trip = tripId ? detail.data : null
    const route = routes.data?.find((r) => r.route_id === routeId)
    const tripLive = live.find((t) => t.trip_id === tripId)
    // The trip's route as stored now: its road line lives there, not on the trip.
    const tripRoute = routes.data?.find((r) => r.route_id === trip?.route_id)
    const { draft } = editor
    // While a pin is being placed the map needs the whole screen, so the sheet drops to its
    // peek; it comes back up when the pin is down. (Laptop: the panel is beside the map.)
    const placingPin = editor.placing !== null
    const [placingSeen, setPlacingSeen] = useState(placingPin)
    if (placingSeen !== placingPin) {
        setPlacingSeen(placingPin)
        setSnap(placingPin ? 'peek' : 'half')
    }
    const placingIndex = draft?.points.findIndex((p) => p.key === editor.placing) ?? -1
    const drawnLine = draft ? lineOf(draft) : null

    const replayLat = selectedReplay ? (tripLive?.latitude ?? null) : null
    const replayLng = selectedReplay ? (tripLive?.longitude ?? null) : null

    // Where the camera should go. It moves only when `key` changes.
    const routeFrame = useMemo(() => {
        const stopPoints = (stops: { lat: number; lng: number }[]): LatLngTuple[] =>
            stops.map((s) => [s.lat, s.lng])
        if (draft?.routeId) {
            const points = draft.points.flatMap((p) => {
                const position = positionOf(p)
                return position ? [position] : []
            })
            return { key: `edit-${draft.routeId}`, points }
        }
        if (draft) return null
        if (trip) {
            const points: LatLngTuple[] = [
                ...stopPoints(trip.route_stops ?? []),
                ...trip.path.map((p): LatLngTuple => [p.latitude, p.longitude]),
            ]
            return { key: `trip-${trip.trip_id}-${trip.route_id}-${points.length > 0}`, points }
        }
        if (route) {
            return { key: `route-${route.route_id}`, points: stopPoints(route.stops) }
        }
        return null
    }, [draft, trip, route])
    // A replay has no trip row to frame: frame its vehicle, once, when it first has a
    // position (the key stays the same while it moves, so the camera doesn't chase it).
    const frame =
        replayLat !== null && replayLng !== null
            ? { key: `replay-${tripId}`, points: [[replayLat, replayLng] as LatLngTuple] }
            : routeFrame

    const openComplaints = complaints.data?.filter((c) => c.status === 'open').length
    const error = fleet.error ?? units.error ?? trips.error ?? routes.error ?? complaints.error

    return (
        // Phones: the map fills the page and the panel is a sheet over its bottom edge.
        // `--sheet-h` is that sheet's height, which the map's own overlays (legend,
        // location notes) read to stay above it. From `lg` up: map, then a side panel.
        <div
            ref={rootRef}
            data-sheet={snap}
            style={
                {
                    '--sheet-h': dragHeight !== null ? `${dragHeight}px` : SNAP_HEIGHT[snap],
                } as CSSProperties
            }
            className="group relative h-full overflow-hidden lg:flex lg:flex-row"
        >
            <title>Control Room · MovIO Admin</title>
            <h1 className="sr-only">Control Room</h1>

            <div className="absolute inset-0 lg:relative lg:inset-auto lg:h-full lg:flex-1">
                <ControlMap
                    // While a trip is open, only its vehicle is shown.
                    trips={tripId ? live.filter((t) => t.trip_id === tripId) : live}
                    now={now}
                    selectedTripId={tripId}
                    onSelectTrip={openTrip}
                    stops={draft ? undefined : (trip?.route_stops ?? route?.stops)}
                    routePath={route?.path ?? tripRoute?.path}
                    path={trip ? pathWith(trip, tripLive) : undefined}
                    otherRoutes={
                        view === 'routes' && !draft && !route
                            ? routes.data?.filter((r) => r.is_active)
                            : undefined
                    }
                    onSelectRoute={(id) => open('routes', { route: id })}
                    editing={
                        draft
                            ? {
                                  line: drawnLine
                                      ? {
                                            full: drawnLine,
                                            vertices: bendsOf(draft.line ?? []).map((v) => ({
                                                key: v.key,
                                                position: [v.lat, v.lng],
                                            })),
                                            onMove: editor.moveVertex,
                                            onAdd: editor.addVertex,
                                            onRemove: editor.removeVertex,
                                        }
                                      : null,
                                  pins: draft.points.map((p) => ({
                                      key: p.key,
                                      name: p.name,
                                      position: positionOf(p),
                                  })),
                                  placing: editor.placing,
                                  onPick: editor.pick,
                                  onMove: editor.movePoint,
                              }
                            : undefined
                    }
                    frame={frame}
                    showAllRequest={showAllRequest}
                    // The sheet covers the lower part of the map; the camera keeps clear of it.
                    sheet={isLg ? null : snap}
                />
                {!panelOpen && (
                    <IconButton
                        icon={PanelRightOpen}
                        label="Show panel"
                        aria-expanded={false}
                        aria-controls="control-panel"
                        onClick={() => setPanelOpen(true)}
                        className="bg-surface-lowest shadow-float hover:bg-surface-low absolute top-3 right-14 z-[1000] max-lg:hidden"
                    />
                )}
                {/* Phones: the "all vehicles" button sits under the zoom buttons, since the
                    sheet's tab row has no room for it. Styled like Leaflet's own buttons. */}
                <button
                    type="button"
                    aria-label="Show all vehicles on the map"
                    title="Show all vehicles on the map"
                    disabled={!live.some((t) => t.latitude != null && t.longitude != null)}
                    onClick={() => setShowAllRequest((n) => n + 1)}
                    className="absolute top-[6.7rem] right-[10px] z-[1000] flex h-10 w-10 items-center justify-center rounded-[4px] border-2 border-black/20 bg-white bg-clip-padding text-black disabled:opacity-50 group-data-[sheet=full]:hidden lg:hidden"
                >
                    <Maximize className="h-4 w-4" aria-hidden="true" />
                </button>
                {draft && placingIndex !== -1 && (
                    <p
                        role="status"
                        className="bg-on-surface shadow-float pointer-events-none absolute top-16 left-1/2 z-[1000] w-max max-w-[70%] lg:top-3 -translate-x-1/2 rounded-full px-4 py-2 text-center text-[13px] font-medium text-white"
                    >
                        {touch ? 'Tap' : 'Click'} the map to place:{' '}
                        {pointTitle(placingIndex, draft.points.length)}
                    </p>
                )}
                {error && (
                    <Banner className="shadow-float absolute top-16 right-3 left-3 z-[1000] lg:top-auto lg:right-3 lg:bottom-8 lg:left-auto">
                        {error}
                    </Banner>
                )}
            </div>

            <PanelSheetFrame
                id="control-panel"
                label="Vehicles, trips, routes and complaints"
                dragging={dragHeight !== null}
                hiddenOnWide={!panelOpen}
                collapsed={!isLg && snap === 'peek'}
            >
                <SheetHandle
                    snap={snap}
                    onSnap={setSnap}
                    onDrag={setDragHeight}
                    containerHeight={() => rootRef.current?.clientHeight ?? 600}
                />
                <div className="border-outline-variant flex shrink-0 items-center border-b lg:pr-2">
                    <Tabs
                        label="Control Room lists"
                        compact
                        className="min-w-0 flex-1 border-b-0 px-1"
                        value={view}
                        onChange={(next) => open(next)}
                        tabs={[
                            { value: 'vehicles', label: 'Vehicles', count: units.data?.length },
                            {
                                value: 'trips',
                                label: 'Trips',
                                // Replays of recorded trips are not trips.
                                count: fleet.trips?.filter((t) => !t.replay_of).length,
                            },
                            { value: 'routes', label: 'Routes' },
                            { value: 'complaints', label: 'Complaints', count: openComplaints },
                        ]}
                    />
                    <IconButton
                        icon={Maximize}
                        label="Show all vehicles on the map"
                        disabled={!live.some((t) => t.latitude != null && t.longitude != null)}
                        onClick={() => setShowAllRequest((n) => n + 1)}
                        className="max-lg:hidden"
                    />
                    <IconButton
                        icon={PanelRightClose}
                        label="Hide panel"
                        aria-expanded
                        aria-controls="control-panel"
                        onClick={() => setPanelOpen(false)}
                        className="max-lg:hidden"
                    />
                </div>

                {/* `inert` while the sheet is at its peek: what is cut off can't be tabbed to. */}
                <div
                    inert={!isLg && snap === 'peek'}
                    className="min-h-0 flex-1 overflow-y-auto overscroll-contain"
                >
                    {draft ? (
                        <RouteEditor
                            key={draft.routeId ?? 'new'}
                            editor={editor}
                            onSaved={async (id, message) => {
                                await routes.refresh()
                                showSnackbar(message)
                                open('routes', { route: id })
                            }}
                        />
                    ) : tripId && selectedReplay ? (
                        <ReplayDetail trip={tripLive} now={now} onBack={() => open('trips')} />
                    ) : tripId ? (
                        <TripDetail
                            key={tripId}
                            trip={trip}
                            live={tripLive}
                            routes={routes.data ?? []}
                            error={detail.error}
                            now={now}
                            onBack={() => open('trips')}
                            onChanged={async () => {
                                await Promise.all([
                                    detail.refresh(),
                                    trips.refresh(),
                                    complaints.refresh(),
                                    fleet.refreshTrips(),
                                ])
                            }}
                            onShowRoute={(id) => open('routes', { route: id })}
                        />
                    ) : view === 'vehicles' ? (
                        <FleetList
                            units={units.data}
                            live={live}
                            now={now}
                            onSelectTrip={openTrip}
                        />
                    ) : view === 'trips' ? (
                        <TripList trips={trips.data} live={live} now={now} onSelect={openTrip} />
                    ) : view === 'complaints' ? (
                        <ComplaintList
                            complaints={complaints.data}
                            onChanged={complaints.refresh}
                            onOpenTrip={openTrip}
                        />
                    ) : route ? (
                        <RouteDetail
                            route={route}
                            trips={trips.data ?? []}
                            onBack={() => open('routes')}
                            onEdit={() => editor.open(route)}
                            onChanged={routes.refresh}
                            onSelectTrip={openTrip}
                        />
                    ) : (
                        <RouteList
                            routes={routes.data}
                            trips={trips.data ?? []}
                            onSelect={(id) => open('routes', { route: id })}
                            onNew={() => editor.open(null)}
                        />
                    )}
                </div>
            </PanelSheetFrame>
        </div>
    )
}

// Complaints about the service. Account-deletion requests are handled in Settings.
async function loadComplaints() {
    return (await getComplaints()).filter((c) => c.category === 'complaint')
}
