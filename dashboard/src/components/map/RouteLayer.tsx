import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { pinLabel, pinRole, routePin } from './route-pins'
import type { RoutePoint, RouteStop } from '../../lib/api'

// A route on the map: pins joined in travel order. With a road line drawn by an
// admin, the line follows the road. Without one, the dotted straight lines only
// show the order of the stops, not the road taken.
export function RouteLayer({ stops, path }: { stops: RouteStop[]; path?: RoutePoint[] | null }) {
    return (
        <>
            {path && path.length > 1 ? (
                <Polyline
                    positions={path.map((p) => [p.lat, p.lng])}
                    pathOptions={{ color: '#0f7a52', weight: 5, opacity: 0.75 }}
                />
            ) : (
                <Polyline
                    positions={stops.map((s) => [s.lat, s.lng])}
                    pathOptions={{ color: '#0f7a52', weight: 3, opacity: 0.7, dashArray: '2 8' }}
                />
            )}
            {stops.map((stop, i) => (
                <Marker
                    key={i}
                    position={[stop.lat, stop.lng]}
                    icon={routePin(pinLabel(i, stops.length), pinRole(i, stops.length))}
                >
                    <Tooltip direction="top" offset={[0, -14]}>
                        {stop.name}
                    </Tooltip>
                </Marker>
            ))}
        </>
    )
}
