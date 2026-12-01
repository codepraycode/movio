import { Marker, Polyline, Tooltip } from 'react-leaflet'
import { pinLabel, pinRole, routePin } from './route-pins'
import type { RouteStop } from '../../lib/api'

// A route on the map: pins joined in travel order. The straight lines show order,
// not the road taken.
export function RouteLayer({ stops }: { stops: RouteStop[] }) {
    return (
        <>
            <Polyline
                positions={stops.map((s) => [s.lat, s.lng])}
                pathOptions={{ color: '#0f7a52', weight: 3, opacity: 0.7, dashArray: '2 8' }}
            />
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
