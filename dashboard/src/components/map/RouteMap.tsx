import { MapContainer, Marker, Polyline, TileLayer, Tooltip } from 'react-leaflet'
import { divIcon } from 'leaflet'
import { TILE_ATTRIBUTION, TILE_URL } from './campus'
import type { RouteStop } from '../../lib/api'

const stopIcon = (position: number) =>
    divIcon({
        html: `<span class="stop-marker">${position}</span>`,
        className: '',
        iconSize: [24, 24],
        iconAnchor: [12, 12],
    })

// Where a route's stops actually are - the quickest way to catch a mistyped
// coordinate. Give it a `key` that changes with the stops, so it reframes.
export function RouteMap({ stops }: { stops: RouteStop[] }) {
    const points = stops.map((s) => [s.lat, s.lng] as [number, number])

    return (
        <div className="relative isolate h-full w-full">
            <MapContainer
                bounds={points}
                boundsOptions={{ padding: [40, 40], maxZoom: 17 }}
                className="h-full w-full"
            >
                <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} />
                <Polyline
                    positions={points}
                    pathOptions={{ color: '#0f7a52', weight: 3, opacity: 0.8 }}
                />
                {stops.map((stop, i) => (
                    <Marker key={i} position={[stop.lat, stop.lng]} icon={stopIcon(i + 1)}>
                        <Tooltip direction="top" offset={[0, -12]}>
                            {stop.name}
                        </Tooltip>
                    </Marker>
                ))}
            </MapContainer>
        </div>
    )
}
