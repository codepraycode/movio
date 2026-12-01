import { useEffect, useRef, useState } from 'react'
import { MapContainer, Marker, TileLayer, ZoomControl } from 'react-leaflet'
import type { Map as LeafletMap } from 'leaflet'
import { Crosshair, Maximize } from 'lucide-react'
import { CAMPUS_CENTER, CAMPUS_ZOOM, TILE_ATTRIBUTION, TILE_URL } from './campus'
import { vehicleIcon } from './vehicle-marker'
import type { ActiveTrip } from '../../lib/api'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '../../lib/freshness'

type LocatedTrip = ActiveTrip & { latitude: number; longitude: number }

function isLocated(trip: ActiveTrip): trip is LocatedTrip {
    return trip.latitude != null && trip.longitude != null
}

export function FleetMap({
    trips,
    now,
    selectedId,
    onSelect,
}: {
    trips: ActiveTrip[]
    now: number
    selectedId: string | null
    onSelect: (tripId: string) => void
}) {
    const [map, setMap] = useState<LeafletMap | null>(null)
    const located = trips.filter(isLocated)
    const selected = located.find((t) => t.trip_id === selectedId)
    const hasFramed = useRef(false)

    function showAll() {
        if (!map || located.length === 0) return
        map.fitBounds(
            located.map((t) => [t.latitude, t.longitude]),
            { padding: [60, 60], maxZoom: 17 }
        )
    }

    // Frame the vehicles once, when the first positions appear. After that the
    // admin controls the camera.
    useEffect(() => {
        if (!map || hasFramed.current || located.length === 0) return
        hasFramed.current = true
        map.fitBounds(
            located.map((t) => [t.latitude, t.longitude]),
            { padding: [60, 60], maxZoom: 17 }
        )
    }, [map, located])

    // Move to a vehicle when it is picked (not on every new position).
    useEffect(() => {
        if (!map || !selected) return
        map.flyTo([selected.latitude, selected.longitude], Math.max(map.getZoom(), 17), {
            duration: 0.6,
        })
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [map, selectedId])

    return (
        // `isolate` keeps Leaflet's large z-indexes inside this box.
        <div className="relative isolate h-full w-full">
            <MapContainer
                ref={setMap}
                center={CAMPUS_CENTER}
                zoom={CAMPUS_ZOOM}
                zoomControl={false}
                className="h-full w-full"
            >
                <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} />
                <ZoomControl position="topright" />
                {located.map((trip) => (
                    <Marker
                        key={trip.trip_id}
                        position={[trip.latitude, trip.longitude]}
                        icon={vehicleIcon(
                            trip.vehicle_type,
                            freshnessOf(trip.last_location_at, now),
                            trip.trip_id === selectedId
                        )}
                        title={trip.plate_number}
                        eventHandlers={{ click: () => onSelect(trip.trip_id) }}
                    />
                ))}
            </MapContainer>

            <div className="absolute top-3 left-3 z-[1000] flex gap-2">
                <MapButton icon={Maximize} onClick={showAll} disabled={located.length === 0}>
                    Show all
                </MapButton>
                <MapButton icon={Crosshair} onClick={() => map?.flyTo(CAMPUS_CENTER, CAMPUS_ZOOM)}>
                    Campus
                </MapButton>
            </div>

            <ul className="bg-surface-lowest shadow-float absolute bottom-3 left-3 z-[1000] flex gap-4 rounded-full px-4 py-2 text-xs">
                {(Object.keys(FRESHNESS_LABEL) as Freshness[]).map((state) => (
                    <li key={state} className="flex items-center gap-1.5">
                        <span className={LEGEND_SWATCH[state]} aria-hidden="true" />
                        {FRESHNESS_LABEL[state]}
                    </li>
                ))}
            </ul>
        </div>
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
