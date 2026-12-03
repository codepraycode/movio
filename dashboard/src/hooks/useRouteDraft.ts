import { useState } from 'react'
import type { RouteRecord, RouteStop } from '../lib/api'
import type { LatLngTuple } from 'leaflet'

// A route while it is being drawn. Coordinates stay as text while typing:
// converting early turns an empty box into 0 and silently puts a stop in the sea.
export interface PointDraft {
    key: number
    name: string
    lat: string
    lng: string
}

// A bend in the road line. Only the points BETWEEN the origin and the destination
// are stored: the two ends are always the origin and destination pins, so moving
// those pins moves the line's ends with them.
//
// A vertex with a `pinKey` is a stop the line passes through: its position is the
// stop pin's own (so lat/lng are unused), and the pin is its handle. Plain vertices
// are the bends the admin drags onto the road.
export interface LineVertex {
    key: number
    lat: number
    lng: number
    pinKey?: number
}

// The backend allows 500 points in a line (two of them are the pins).
export const MAX_LINE_VERTICES = 498

export interface RouteDraft {
    routeId: string | null // null = a new route
    name: string
    points: PointDraft[] // origin, stops in travel order, destination
    line: LineVertex[] | null // null = no road line drawn (straight segments)
}

let nextKey = 0
const blankPoint = (): PointDraft => ({ key: ++nextKey, name: '', lat: '', lng: '' })

const toDraft = (stop: RouteStop): PointDraft => ({
    key: ++nextKey,
    name: stop.name,
    lat: String(stop.lat),
    lng: String(stop.lng),
})

const toVertex = (lat: number, lng: number): LineVertex => ({ key: ++nextKey, lat, lng })

// Six decimals is about 10 cm: far finer than a stop or a bend needs.
const round6 = (n: number) => Number(n.toFixed(6))

/** The point's position, or null while it has none that is valid. */
export function positionOf(point: PointDraft): [number, number] | null {
    const lat = Number(point.lat)
    const lng = Number(point.lng)
    const typed = point.lat.trim() !== '' && point.lng.trim() !== ''
    return typed && Math.abs(lat) <= 90 && Math.abs(lng) <= 180 ? [lat, lng] : null
}

/** The whole road line, origin pin to destination pin, or null if there is none to show. */
export function lineOf(draft: RouteDraft): LatLngTuple[] | null {
    if (!draft.line) return null
    const origin = positionOf(draft.points[0])
    const destination = positionOf(draft.points[draft.points.length - 1])
    if (!origin || !destination) return null
    const between = draft.line.flatMap((v): LatLngTuple[] => {
        if (v.pinKey === undefined) return [[v.lat, v.lng]]
        const pin = draft.points.find((p) => p.key === v.pinKey)
        const position = pin ? positionOf(pin) : null
        return position ? [position] : [] // a stop with no pin yet is skipped
    })
    return [origin, ...between, destination]
}

/** The bends the admin can drag (stops on the line use their own pin as the handle). */
export const bendsOf = (line: LineVertex[]) => line.filter((v) => v.pinKey === undefined)

export function useRouteDraft() {
    const [draft, setDraft] = useState<RouteDraft | null>(null)
    const [placing, setPlacing] = useState<number | null>(null) // the point the next click sets

    function open(route: RouteRecord | null) {
        const points = route ? route.stops.map(toDraft) : [blankPoint(), blankPoint()]
        // A saved line starts and ends on the pins, so keep only what is in between.
        // A point sitting exactly on a stop is that stop (it was seeded from the pin).
        const stopPins = points.slice(1, -1)
        const line =
            route?.path && route.path.length >= 2
                ? route.path.slice(1, -1).map((p) => {
                      const vertex = toVertex(p.lat, p.lng)
                      const pin = stopPins.find((s) => {
                          const at = positionOf(s)
                          return at && at[0] === p.lat && at[1] === p.lng
                      })
                      if (pin) stopPins.splice(stopPins.indexOf(pin), 1) // each stop once
                      return pin ? { ...vertex, pinKey: pin.key } : vertex
                  })
                : null
        setDraft({ routeId: route?.route_id ?? null, name: route?.route_name ?? '', points, line })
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

    const movePoint = (key: number, lat: number, lng: number) =>
        setPoint(key, { lat: lat.toFixed(6), lng: lng.toFixed(6) })

    // ── The road line ────────────────────────────────────────────────────────
    // "Draw" and "reset" are the same thing: a line through the stops in order,
    // ready to be bent onto the road.
    function startLine() {
        setDraft((d) => {
            if (!d) return d
            const stops = d.points.slice(1, -1).filter((p) => positionOf(p) !== null)
            return { ...d, line: stops.map((p) => ({ ...toVertex(0, 0), pinKey: p.key })) }
        })
    }
    const clearLine = () => setDraft((d) => d && { ...d, line: null })

    function moveVertex(key: number, lat: number, lng: number) {
        setDraft((d) => {
            if (!d?.line) return d
            const line = d.line.map((v) =>
                v.key === key ? { ...v, lat: round6(lat), lng: round6(lng) } : v
            )
            return { ...d, line }
        })
    }

    // `index` is where the new bend goes among the bends (0 = first after the origin).
    function addVertex(index: number, lat: number, lng: number) {
        setDraft((d) => {
            if (!d?.line || d.line.length >= MAX_LINE_VERTICES) return d
            const line = [...d.line]
            line.splice(index, 0, toVertex(round6(lat), round6(lng)))
            return { ...d, line }
        })
    }

    function removeVertex(key: number) {
        setDraft((d) => {
            if (!d?.line) return d
            return { ...d, line: d.line.filter((v) => v.key !== key) }
        })
    }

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
        setDraft(
            (d) =>
                d && {
                    ...d,
                    points: d.points.filter((p) => p.key !== key),
                    // The line no longer passes through a stop that is gone.
                    line: d.line && d.line.filter((v) => v.pinKey !== key),
                }
        )
        if (placing === key) setPlacing(null)
    }

    // Order is the order of travel. Moving past an end makes it the new origin or
    // destination.
    function reorder(index: number, by: -1 | 1) {
        setDraft((d) => {
            if (!d) return d
            const points = [...d.points]
            const [a, b] = [points[index].key, points[index + by].key]
            ;[points[index], points[index + by]] = [points[index + by], points[index]]
            // Keep the line visiting the two stops in their new order too.
            let line = d.line
            if (line) {
                const i = line.findIndex((v) => v.pinKey === a)
                const j = line.findIndex((v) => v.pinKey === b)
                if (i !== -1 && j !== -1) {
                    line = [...line]
                    ;[line[i], line[j]] = [line[j], line[i]]
                }
            }
            return { ...d, points, line }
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
        startLine,
        clearLine,
        moveVertex,
        addVertex,
        removeVertex,
        pick,
        addStop,
        removeStop,
        reorder,
    }
}

export type RouteDraftEditor = ReturnType<typeof useRouteDraft>
