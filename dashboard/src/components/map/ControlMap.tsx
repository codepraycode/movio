import { useEffect, useRef, useState } from 'react'
import { Circle, Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import { divIcon, DomEvent, LineUtil } from 'leaflet'
import type { LatLng, LatLngTuple, Map as LeafletMap, Marker as LeafletMarker } from 'leaflet'
import { LocateFixed, TriangleAlert, X, type LucideIcon } from 'lucide-react'
import { CampusMap } from './CampusMap'
import { RouteLayer } from './RouteLayer'
import { vehicleIcon } from './vehicle-marker'
import { GlideMarker } from './GlideMarker'
import { pinLabel, pinRole, routePin } from './route-pins'
import { isOnCampus } from './campus'
import type { ActiveTrip, RoutePoint, RouteRecord, RouteStop, TripPosition } from '../../lib/api'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '../../lib/freshness'
import { distanceToCampusMetres, formatCoords, formatDistance } from '../../lib/geo'
import { useUserLocation } from '../../lib/use-user-location'
import { PEEK_PX, type Snap } from '../control/sheet-snap'

// A bend in a route's road line (see EditorLayer).
const LINE_HANDLE = divIcon({
    html: '<span class="line-handle"></span>',
    className: '',
    iconSize: [14, 14],
    iconAnchor: [7, 7],
})

// "You are here". Blue, because nothing else on the map is.
const USER_ICON = divIcon({
    html: '<span class="user-dot"></span>',
    className: '',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
})

type LocatedTrip = ActiveTrip & { latitude: number; longitude: number }

const isLocated = (trip: ActiveTrip): trip is LocatedTrip =>
    trip.latitude != null && trip.longitude != null

// A point being placed in the route editor. `position` is null until it is set.
export interface EditorPin {
    key: number
    name: string
    position: LatLngTuple | null
}

// A bend in the road line being drawn: draggable handle between the two end pins.
export interface LineEditing {
    full: LatLngTuple[] // origin pin, every bend, destination pin
    vertices: { key: number; position: LatLngTuple }[] // the bends only
    onMove: (key: number, lat: number, lng: number) => void
    onAdd: (index: number, lat: number, lng: number) => void
    onRemove: (key: number) => void
}

export interface RouteEditing {
    line: LineEditing | null // null = no road line drawn yet
    pins: EditorPin[] // origin, stops, destination
    placing: number | null // key of the pin the next click sets
    onPick: (lat: number, lng: number) => void
    onMove: (key: number, lat: number, lng: number) => void
}

interface ControlMapProps {
    trips: ActiveTrip[]
    now: number
    selectedTripId: string | null
    onSelectTrip: (tripId: string) => void
    stops?: RouteStop[] // route of the selected trip, or the selected route
    routePath?: RoutePoint[] | null // that route's road line, if one was drawn
    path?: TripPosition[] // where the selected trip has been
    otherRoutes?: RouteRecord[] // drawn faintly, clickable
    onSelectRoute?: (routeId: string) => void
    editing?: RouteEditing
    // The camera moves to `frame.points` whenever `frame.key` changes, and at no
    // other time: after that the admin controls it.
    frame: { key: string; points: LatLngTuple[] } | null
    // Each time this number goes up, the camera fits every located vehicle. The
    // button for it lives in the Control Room panel.
    showAllRequest: number
    // Phones: how high the Control Room's sheet stands over the map (null = no sheet).
    sheet: Snap | null
}

// The part of the map the sheet covers, in pixels, so the camera can keep clear of it.
function coveredByTheSheet(map: LeafletMap, sheet: Snap | null) {
    if (sheet === null) return 0
    return sheet === 'peek' ? PEEK_PX : Math.round(map.getSize().y * 0.52)
}

export function ControlMap({
    trips,
    now,
    selectedTripId,
    onSelectTrip,
    stops,
    routePath,
    path,
    otherRoutes,
    onSelectRoute,
    editing,
    frame,
    showAllRequest,
    sheet,
}: ControlMapProps) {
    const [map, setMap] = useState<LeafletMap | null>(null)
    const located = trips.filter(isLocated)
    const offCampus = located.filter((t) => !isOnCampus(t.latitude, t.longitude))

    // The admin's own position. Asked for only when they press the button.
    const me = useUserLocation()
    const [noticeDismissed, setNoticeDismissed] = useState(false)
    const flyWhenReady = useRef(false) // true from the press until the first position arrives
    const meOnCampus = me.position ? isOnCampus(me.position.lat, me.position.lng) : false

    useEffect(() => {
        if (!flyWhenReady.current || !me.position || !map) return
        flyWhenReady.current = false
        if (isOnCampus(me.position.lat, me.position.lng)) {
            map.flyTo([me.position.lat, me.position.lng], 18)
        }
    }, [me.position, map])

    function locate() {
        setNoticeDismissed(false)
        if (me.status === 'ready' && me.position) {
            if (meOnCampus) map?.flyTo([me.position.lat, me.position.lng], 18)
            return // off campus: the notice already says so, and the map can't go there
        }
        flyWhenReady.current = true
        me.start()
    }

    let notice: string | null = null
    if (me.status === 'locating') notice = 'Finding your location…'
    else if (me.status === 'denied')
        notice =
            "Location is turned off for this site. The map uses it to show where you are and to tell you when you're off campus. Allow it in the browser's site settings, then press My location again."
    else if (me.status === 'unavailable')
        notice =
            "Couldn't work out where you are. Check that location is turned on, then try again."
    else if (me.status === 'unsupported') notice = "This browser can't share your location."
    else if (me.status === 'ready' && me.position && !meOnCampus)
        notice = `You're off campus · ${formatDistance(
            distanceToCampusMetres(me.position.lat, me.position.lng)
        )} from the campus premises.`

    // Fit all vehicles when the panel's "All vehicles" button is pressed, and at no
    // other time: new positions must not move the camera.
    useEffect(() => {
        if (!map || showAllRequest === 0 || located.length === 0) return
        map.fitBounds(
            located.map((t) => [t.latitude, t.longitude]),
            {
                paddingTopLeft: [60, 60],
                paddingBottomRight: [60, 60 + coveredByTheSheet(map, sheet)],
                maxZoom: 17,
            }
        )
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, showAllRequest])

    return (
        // `isolate` keeps Leaflet's large z-indexes inside this box.
        <div className="relative isolate h-full w-full">
            <CampusMap onReady={setMap}>
                <Camera frame={frame} sheet={sheet} />

                {otherRoutes?.map((route) => (
                    <Polyline
                        key={route.route_id}
                        positions={(route.path ?? route.stops).map((s) => [s.lat, s.lng])}
                        pathOptions={{ color: '#4b5951', weight: 5, opacity: 0.35 }}
                        eventHandlers={{ click: () => onSelectRoute?.(route.route_id) }}
                    >
                        <Tooltip sticky>{route.route_name}</Tooltip>
                    </Polyline>
                ))}

                {stops && <RouteLayer stops={stops} path={routePath} />}

                {me.position && meOnCampus && (
                    <>
                        <Circle
                            center={[me.position.lat, me.position.lng]}
                            radius={me.position.accuracy}
                            pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.12 }}
                            interactive={false}
                        />
                        <Marker
                            position={[me.position.lat, me.position.lng]}
                            icon={USER_ICON}
                            interactive={false}
                            zIndexOffset={-500} // vehicles stay on top of you
                        />
                    </>
                )}

                {path && path.length > 1 && (
                    <Polyline
                        positions={path.map((p) => [p.latitude, p.longitude])}
                        pathOptions={{ color: '#0f7a52', weight: 5, opacity: 0.85 }}
                    />
                )}

                {editing ? (
                    <EditorLayer {...editing} />
                ) : (
                    located.map((trip) => (
                        <GlideMarker
                            key={trip.trip_id}
                            position={[trip.latitude, trip.longitude]}
                            icon={vehicleIcon(
                                trip.vehicle_type,
                                freshnessOf(trip.last_location_at, now),
                                trip.trip_id === selectedTripId
                            )}
                            zIndexOffset={1000} // vehicles sit above stop pins
                            eventHandlers={{ click: () => onSelectTrip(trip.trip_id) }}
                        >
                            <Tooltip direction="top" offset={[0, -14]}>
                                {trip.plate_number}
                                <br />
                                <span className="font-mono">
                                    {formatCoords(trip.latitude, trip.longitude)}
                                </span>
                            </Tooltip>
                        </GlideMarker>
                    ))
                )}
            </CampusMap>

            <div className="absolute top-3 left-3 z-[1000] flex flex-wrap gap-2">
                <MapButton icon={LocateFixed} onClick={locate}>
                    {me.status === 'locating' ? 'Locating…' : 'My location'}
                </MapButton>
            </div>

            {!editing && offCampus.length > 0 && (
                <p className="bg-warning-container text-on-warning-container shadow-float absolute top-15 left-3 z-[1000] flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Off campus: {offCampus.map((t) => t.plate_number).join(', ')}
                </p>
            )}

            {/* Notes along the bottom. On a phone they stack in one column that rides on the
                sheet's top edge (and steps aside when the sheet is full). From `lg` up the
                wrapper disappears and each note sits in its own corner, as before. */}
            <div className="pointer-events-none absolute inset-x-3 bottom-[calc(var(--sheet-h,0px)+0.75rem)] z-[1000] flex flex-col items-start gap-2 transition-[bottom] duration-200 group-data-[sheet=full]:hidden lg:contents">
                {notice && !noticeDismissed && (
                    <p
                        role="status"
                        className={`shadow-float pointer-events-auto absolute right-3 bottom-14 left-3 z-[1000] flex max-w-md items-start gap-2 rounded-2xl px-3.5 py-2.5 text-xs font-medium max-lg:static max-lg:w-full ${
                            me.status === 'locating'
                                ? 'bg-surface-lowest'
                                : 'bg-warning-container text-on-warning-container'
                        }`}
                    >
                        <TriangleAlert className="mt-0.5 h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                        <span>{notice}</span>
                        {me.status !== 'locating' && (
                            <button
                                type="button"
                                onClick={() => setNoticeDismissed(true)}
                                aria-label="Dismiss"
                                className="ml-auto shrink-0"
                            >
                                <X className="h-3.5 w-3.5" />
                            </button>
                        )}
                    </p>
                )}

                {me.position && (
                    <p className="bg-surface-lowest shadow-float pointer-events-auto absolute right-3 bottom-3 z-[1000] rounded-2xl px-3.5 py-2 text-xs max-lg:static lg:rounded-full">
                        <span className="font-medium">
                            {meOnCampus ? "You're on campus" : "You're off campus"}
                        </span>
                        <span className="text-on-surface-variant font-mono">
                            {' '}
                            · {formatCoords(me.position.lat, me.position.lng)} · ±
                            {Math.round(me.position.accuracy)} m
                        </span>
                    </p>
                )}

                {!editing && (
                    <ul className="bg-surface-lowest shadow-float pointer-events-auto absolute bottom-3 left-3 z-[1000] flex gap-4 rounded-full px-4 py-2 text-xs max-lg:static">
                        {(Object.keys(FRESHNESS_LABEL) as Freshness[]).map((state) => (
                            <li key={state} className="flex items-center gap-1.5">
                                <span className={LEGEND_SWATCH[state]} aria-hidden="true" />
                                {FRESHNESS_LABEL[state]}
                            </li>
                        ))}
                    </ul>
                )}
            </div>
        </div>
    )
}

function Camera({ frame, sheet }: { frame: ControlMapProps['frame']; sheet: Snap | null }) {
    const map = useMap()
    useEffect(() => {
        if (!frame || frame.points.length === 0) return
        map.fitBounds(frame.points, {
            paddingTopLeft: [50, 50],
            paddingBottomRight: [50, 50 + coveredByTheSheet(map, sheet)],
            maxZoom: 17,
        })
        // Only a new key moves the camera: new positions of the same thing don't.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, frame?.key])
    return null
}

// Click to drop the pin being placed; drag any pin to adjust it. Admins only: this
// whole dashboard is, and the backend checks every save.
function EditorLayer({ pins, line, placing, onPick, onMove }: RouteEditing) {
    const map = useMap()
    useMapEvents({
        click: (e) => placing !== null && onPick(e.latlng.lat, e.latlng.lng),
    })

    useEffect(() => {
        const container = map.getContainer()
        container.classList.toggle('map-picking', placing !== null)
        return () => container.classList.remove('map-picking')
    }, [map, placing])

    const placed = pins.flatMap((pin) => (pin.position ? [pin.position] : []))

    // A click on the road line adds a bend there: it goes into the segment that was
    // clicked, on the line itself, so the line doesn't change shape until it's dragged.
    function addBendAt(clicked: LatLng) {
        if (!line) return
        const at = map.latLngToLayerPoint(clicked)
        let best = { segment: 0, distance: Infinity, point: at }
        for (let i = 0; i < line.full.length - 1; i++) {
            const a = map.latLngToLayerPoint(line.full[i])
            const b = map.latLngToLayerPoint(line.full[i + 1])
            const distance = LineUtil.pointToSegmentDistance(at, a, b)
            if (distance < best.distance) {
                best = { segment: i, distance, point: LineUtil.closestPointOnSegment(at, a, b) }
            }
        }
        const { lat, lng } = map.layerPointToLatLng(best.point)
        line.onAdd(best.segment, lat, lng) // bend i sits between full[i] and full[i + 1]
    }

    return (
        <>
            {line ? (
                <Polyline
                    positions={line.full}
                    pathOptions={{ color: '#0f7a52', weight: 5, opacity: 0.85 }}
                    // While a pin is being placed, a click belongs to the pin.
                    interactive={placing === null}
                    eventHandlers={{
                        click: (e) => {
                            DomEvent.stopPropagation(e)
                            addBendAt(e.latlng)
                        },
                    }}
                />
            ) : (
                <Polyline
                    positions={placed}
                    pathOptions={{ color: '#0f7a52', weight: 3, opacity: 0.7, dashArray: '2 8' }}
                />
            )}
            {line?.vertices.map((vertex) => (
                <Marker
                    key={vertex.key}
                    position={vertex.position}
                    draggable
                    icon={LINE_HANDLE}
                    zIndexOffset={-100} // pins stay on top of bends
                    eventHandlers={{
                        dragend: (e) => {
                            const { lat, lng } = (e.target as LeafletMarker).getLatLng()
                            line.onMove(vertex.key, lat, lng)
                        },
                        // Double-click, or right-click, takes the bend out.
                        dblclick: () => line.onRemove(vertex.key),
                        contextmenu: (e) => {
                            DomEvent.preventDefault(e.originalEvent) // no browser menu
                            line.onRemove(vertex.key)
                        },
                    }}
                />
            ))}
            {pins.map((pin, i) =>
                pin.position ? (
                    <Marker
                        key={pin.key}
                        position={pin.position}
                        draggable
                        icon={routePin(
                            pinLabel(i, pins.length),
                            pinRole(i, pins.length),
                            pin.key === placing
                        )}
                        eventHandlers={{
                            dragend: (e) => {
                                const { lat, lng } = (e.target as LeafletMarker).getLatLng()
                                onMove(pin.key, lat, lng)
                            },
                        }}
                    >
                        {pin.name && (
                            <Tooltip direction="top" offset={[0, -14]}>
                                {pin.name}
                            </Tooltip>
                        )}
                    </Marker>
                ) : null
            )}
        </>
    )
}

const LEGEND_SWATCH: Record<Freshness, string> = {
    live: 'h-3 w-3 rounded-full bg-live',
    delayed: 'h-3 w-3 rounded-full border-2 border-delayed',
    offline: 'h-3 w-3 rounded-full border-2 border-dashed border-offline',
}

function MapButton({
    icon: Icon,
    children,
    ...props
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: LucideIcon }) {
    return (
        <button
            type="button"
            className="bg-surface-lowest shadow-float hover:bg-surface-low inline-flex h-10 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium disabled:opacity-50 lg:h-9"
            {...props}
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {children}
        </button>
    )
}
