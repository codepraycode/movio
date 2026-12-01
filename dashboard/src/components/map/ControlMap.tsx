import { useEffect, useState } from 'react'
import { Marker, Polyline, Tooltip, useMap, useMapEvents } from 'react-leaflet'
import type { LatLngTuple, Map as LeafletMap, Marker as LeafletMarker } from 'leaflet'
import { Crosshair, Maximize, TriangleAlert } from 'lucide-react'
import { CampusMap } from './CampusMap'
import { RouteLayer } from './RouteLayer'
import { vehicleIcon } from './vehicle-marker'
import { pinLabel, pinRole, routePin } from './route-pins'
import { CAMPUS_CENTER, CAMPUS_ZOOM, isOnCampus } from './campus'
import type { ActiveTrip, RouteRecord, RouteStop, TripPosition } from '../../lib/api'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '../../lib/freshness'

type LocatedTrip = ActiveTrip & { latitude: number; longitude: number }

const isLocated = (trip: ActiveTrip): trip is LocatedTrip =>
    trip.latitude != null && trip.longitude != null

// A point being placed in the route editor. `position` is null until it is set.
export interface EditorPin {
    key: number
    name: string
    position: LatLngTuple | null
}

export interface RouteEditing {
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
    path?: TripPosition[] // where the selected trip has been
    otherRoutes?: RouteRecord[] // drawn faintly, clickable
    onSelectRoute?: (routeId: string) => void
    editing?: RouteEditing
    // The camera moves to `frame.points` whenever `frame.key` changes, and at no
    // other time: after that the admin controls it.
    frame: { key: string; points: LatLngTuple[] } | null
}

export function ControlMap({
    trips,
    now,
    selectedTripId,
    onSelectTrip,
    stops,
    path,
    otherRoutes,
    onSelectRoute,
    editing,
    frame,
}: ControlMapProps) {
    const [map, setMap] = useState<LeafletMap | null>(null)
    const located = trips.filter(isLocated)
    const offCampus = located.filter((t) => !isOnCampus(t.latitude, t.longitude))

    function showVehicles() {
        map?.fitBounds(
            located.map((t) => [t.latitude, t.longitude]),
            { padding: [60, 60], maxZoom: 17 }
        )
    }

    return (
        // `isolate` keeps Leaflet's large z-indexes inside this box.
        <div className="relative isolate h-full w-full">
            <CampusMap onReady={setMap}>
                <Camera frame={frame} />

                {otherRoutes?.map((route) => (
                    <Polyline
                        key={route.route_id}
                        positions={route.stops.map((s) => [s.lat, s.lng])}
                        pathOptions={{ color: '#4b5951', weight: 5, opacity: 0.35 }}
                        eventHandlers={{ click: () => onSelectRoute?.(route.route_id) }}
                    >
                        <Tooltip sticky>{route.route_name}</Tooltip>
                    </Polyline>
                ))}

                {stops && <RouteLayer stops={stops} />}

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
                        <Marker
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
                            <Tooltip direction="top" offset={[0, -20]}>
                                {trip.plate_number}
                            </Tooltip>
                        </Marker>
                    ))
                )}
            </CampusMap>

            <div className="absolute top-3 left-3 z-[1000] flex flex-wrap gap-2">
                {!editing && (
                    <MapButton icon={Maximize} onClick={showVehicles} disabled={!located.length}>
                        All vehicles
                    </MapButton>
                )}
                <MapButton icon={Crosshair} onClick={() => map?.flyTo(CAMPUS_CENTER, CAMPUS_ZOOM)}>
                    Campus
                </MapButton>
            </div>

            {!editing && offCampus.length > 0 && (
                <p className="bg-warning-container text-on-warning-container shadow-float absolute top-15 left-3 z-[1000] flex items-center gap-2 rounded-full px-3.5 py-2 text-xs font-medium">
                    <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                    Outside the campus map: {offCampus.map((t) => t.plate_number).join(', ')}
                </p>
            )}

            {!editing && (
                <ul className="bg-surface-lowest shadow-float absolute bottom-3 left-3 z-[1000] flex gap-4 rounded-full px-4 py-2 text-xs">
                    {(Object.keys(FRESHNESS_LABEL) as Freshness[]).map((state) => (
                        <li key={state} className="flex items-center gap-1.5">
                            <span className={LEGEND_SWATCH[state]} aria-hidden="true" />
                            {FRESHNESS_LABEL[state]}
                        </li>
                    ))}
                </ul>
            )}
        </div>
    )
}

function Camera({ frame }: { frame: ControlMapProps['frame'] }) {
    const map = useMap()
    useEffect(() => {
        if (!frame || frame.points.length === 0) return
        map.fitBounds(frame.points, { padding: [50, 50], maxZoom: 17 })
        // Only a new key moves the camera: new positions of the same thing don't.
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, frame?.key])
    return null
}

// Click to drop the pin being placed; drag any pin to adjust it. Admins only: this
// whole dashboard is, and the backend checks every save.
function EditorLayer({ pins, placing, onPick, onMove }: RouteEditing) {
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

    return (
        <>
            <Polyline
                positions={placed}
                pathOptions={{ color: '#0f7a52', weight: 3, opacity: 0.7, dashArray: '2 8' }}
            />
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
}: React.ButtonHTMLAttributes<HTMLButtonElement> & { icon: typeof Crosshair }) {
    return (
        <button
            type="button"
            className="bg-surface-lowest shadow-float hover:bg-surface-low inline-flex h-9 items-center gap-1.5 rounded-full px-3.5 text-[13px] font-medium disabled:opacity-50"
            {...props}
        >
            <Icon className="h-4 w-4" aria-hidden="true" />
            {children}
        </button>
    )
}
