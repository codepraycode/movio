import { useState } from 'react'
import type { RouteRecord, RouteStop } from '../lib/api'

// A route while it is being drawn. Coordinates stay as text while typing:
// converting early turns an empty box into 0 and silently puts a stop in the sea.
export interface PointDraft {
    key: number
    name: string
    lat: string
    lng: string
}

export interface RouteDraft {
    routeId: string | null // null = a new route
    name: string
    points: PointDraft[] // origin, stops in travel order, destination
}

let nextKey = 0
const blankPoint = (): PointDraft => ({ key: ++nextKey, name: '', lat: '', lng: '' })

const toDraft = (stop: RouteStop): PointDraft => ({
    key: ++nextKey,
    name: stop.name,
    lat: String(stop.lat),
    lng: String(stop.lng),
})

/** The point's position, or null while it has none that is valid. */
export function positionOf(point: PointDraft): [number, number] | null {
    const lat = Number(point.lat)
    const lng = Number(point.lng)
    const typed = point.lat.trim() !== '' && point.lng.trim() !== ''
    return typed && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}

export function useRouteDraft() {
    const [draft, setDraft] = useState<RouteDraft | null>(null)
    const [placing, setPlacing] = useState<number | null>(null) // the point the next click sets

    function open(route: RouteRecord | null) {
        const points = route ? route.stops.map(toDraft) : [blankPoint(), blankPoint()]
        setDraft({ routeId: route?.route_id ?? null, name: route?.route_name ?? '', points })
        setPlacing(route ? null : points[0].key)
    }

    function close() {
        setDraft(null)
        setPlacing(null)
    }

    const setName = (name: string) => setDraft((d) => d && { ...d, name })

    function setPoint(key: number, patch: Partial<PointDraft>) {
        setDraft(
            (d) =>
                d && {
                    ...d,
                    points: d.points.map((p) => (p.key === key ? { ...p, ...patch } : p)),
                }
        )
    }

    // Six decimals is about 10 cm: far finer than a stop needs.
    const movePoint = (key: number, lat: number, lng: number) =>
        setPoint(key, { lat: lat.toFixed(6), lng: lng.toFixed(6) })

    // A click on the map while placing.
    function pick(lat: number, lng: number) {
        if (!draft || placing === null) return
        movePoint(placing, lat, lng)
        // After the origin comes the destination, if it still has no pin.
        const destination = draft.points[draft.points.length - 1]
        const next = placing === draft.points[0].key && !positionOf(destination)
        setPlacing(next ? destination.key : null)
    }

    // A new stop goes just before the destination, ready to be placed.
    function addStop() {
        const stop = blankPoint()
        setDraft((d) => {
            if (!d) return d
            const points = [...d.points]
            points.splice(points.length - 1, 0, stop)
            return { ...d, points }
        })
        setPlacing(stop.key)
    }

    function removeStop(key: number) {
        setDraft((d) => d && { ...d, points: d.points.filter((p) => p.key !== key) })
        if (placing === key) setPlacing(null)
    }

    // Order is the order of travel. Moving past an end makes it the new origin or
    // destination.
    function reorder(index: number, by: -1 | 1) {
        setDraft((d) => {
            if (!d) return d
            const points = [...d.points]
            ;[points[index], points[index + by]] = [points[index + by], points[index]]
            return { ...d, points }
        })
    }

    return {
        draft,
        placing,
        setPlacing,
        open,
        close,
        setName,
        setPoint,
        movePoint,
        pick,
        addStop,
        removeStop,
        reorder,
    }
}

export type RouteDraftEditor = ReturnType<typeof useRouteDraft>
