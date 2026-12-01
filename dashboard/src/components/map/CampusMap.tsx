import { useEffect, type ReactNode } from 'react'
import { MapContainer, TileLayer, useMap, ZoomControl } from 'react-leaflet'
import type { Map as LeafletMap } from 'leaflet'
import {
    CAMPUS_BOUNDS,
    CAMPUS_CENTER,
    CAMPUS_ZOOM,
    MAX_ZOOM,
    TILE_ATTRIBUTION,
    TILE_URL,
} from './campus'

// Zooming out stops where the screen would start showing more than the campus. It
// depends on the size of the map, so it is worked out again when that changes.
function CampusFence() {
    const map = useMap()
    useEffect(() => {
        const apply = () => map.setMinZoom(map.getBoundsZoom(CAMPUS_BOUNDS, true))
        apply()
        map.on('resize', apply)
        return () => {
            map.off('resize', apply)
        }
    }, [map])
    return null
}

// The one base map of the dashboard: panning and zooming stay on campus.
export function CampusMap({
    onReady,
    children,
}: {
    onReady?: (map: LeafletMap | null) => void
    children: ReactNode
}) {
    return (
        <MapContainer
            ref={onReady}
            center={CAMPUS_CENTER}
            zoom={CAMPUS_ZOOM}
            maxZoom={MAX_ZOOM}
            maxBounds={CAMPUS_BOUNDS}
            maxBoundsViscosity={1}
            zoomControl={false}
            className="h-full w-full"
        >
            <TileLayer attribution={TILE_ATTRIBUTION} url={TILE_URL} maxZoom={MAX_ZOOM} />
            <ZoomControl position="topright" />
            <CampusFence />
            {children}
        </MapContainer>
    )
}
