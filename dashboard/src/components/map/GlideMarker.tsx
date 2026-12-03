import { useEffect, useRef, useState, type ComponentProps } from 'react'
import { Marker } from 'react-leaflet'
import type { Marker as LeafletMarker } from 'leaflet'

type Props = Omit<ComponentProps<typeof Marker>, 'position'> & {
    position: [number, number]
}

// A vehicle pin that glides between pings instead of jumping.
//
// Each glide lasts as long as the previous ping took to arrive, so the pin is
// still moving when the next one comes (it shows where the vehicle was about one
// ping ago: the price of continuous motion). Linear, not eased, because easing
// would slow it to a stop at every ping. Same rule as the Android app.
const SHORTEST_MS = 800
const LONGEST_MS = 6000

export function GlideMarker({ position, ...rest }: Props) {
    const markerRef = useRef<LeafletMarker | null>(null)
    // react-leaflet moves a Marker whenever its `position` prop changes, so it gets
    // only the first position; every later one is animated by hand below.
    const [first] = useState(position)
    const last = useRef({ at: 0, lat: position[0], lng: position[1] })
    const frame = useRef(0)

    useEffect(() => {
        const marker = markerRef.current
        if (!marker) return
        const [lat, lng] = position
        if (lat === last.current.lat && lng === last.current.lng) return

        const now = performance.now()
        // First move after mount: no previous ping time, so use the shortest glide.
        const gap = last.current.at === 0 ? 0 : now - last.current.at
        const duration = Math.min(LONGEST_MS, Math.max(SHORTEST_MS, gap))
        const from = marker.getLatLng()
        last.current = { at: now, lat, lng }
        cancelAnimationFrame(frame.current)

        const step = (t: number) => {
            const k = Math.min(1, (t - now) / duration)
            marker.setLatLng([from.lat + (lat - from.lat) * k, from.lng + (lng - from.lng) * k])
            if (k < 1) frame.current = requestAnimationFrame(step)
        }
        frame.current = requestAnimationFrame(step)
    }, [position])

    useEffect(() => () => cancelAnimationFrame(frame.current), [])

    return <Marker ref={markerRef} position={first} {...rest} />
}
