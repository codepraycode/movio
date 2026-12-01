import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import { ArrowLeft, Crosshair, RefreshCw, WifiOff, X } from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { Seo } from '@/components/Seo'
import { fetchActiveTrips, normalizeTrip, type PublicTrip } from '@/lib/track-api'
import { getSocket } from '@/lib/socket'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '@/lib/freshness'
import { useNow } from '@/lib/use-now'
import { vehicleGlyph, vehicleIcon, type VehicleType } from '@/lib/vehicle-marker'

// ── Campus geography (mirrors the mobile live map) ──────────────────────────
const SOUTHGATE: [number, number] = [7.303739, 5.138726]
// FUTA fence — the map is hard-contained inside this box (a campus map, not a
// world map). NE (top) and SW (bottom) corners, same values as mobile.
const FUTA_BOUNDS = L.latLngBounds([7.28887, 5.10894], [7.31914, 5.15525])

// Colour says how fresh a position is; the icon says what kind of vehicle it is.
const TYPE_LABEL: Record<VehicleType, string> = { bus: 'Bus', cab: 'Cab', tricycle: 'Keke' }

function asType(type: string): VehicleType {
    return type === 'cab' || type === 'tricycle' ? type : 'bus'
}

const STATES: Freshness[] = ['live', 'delayed', 'offline']

// ── Helper map children ─────────────────────────────────────────────────────

/** Frames the camera onto the vehicles the first time any appear. */
function FitOnce({ points, enabled }: { points: [number, number][]; enabled: boolean }) {
    const map = useMap()
    const done = useRef(false)
    useEffect(() => {
        if (done.current || !enabled || points.length === 0) return
        done.current = true
        if (points.length === 1) {
            map.setView(points[0], 16)
        } else {
            map.fitBounds(points, { padding: [64, 64], maxZoom: 16 })
        }
    }, [map, points, enabled])
    return null
}

/** Deselects when the empty map is clicked. */
function MapClick({ onClick }: { onClick: () => void }) {
    useMapEvents({ click: () => onClick() })
    return null
}

// ── Page ────────────────────────────────────────────────────────────────────

export function LiveMap() {
    const [trips, setTrips] = useState<Record<string, PublicTrip>>({})
    const [selectedId, setSelectedId] = useState<string | null>(null)
    const [loading, setLoading] = useState(true)
    const [offline, setOffline] = useState(false)
    const [connected, setConnected] = useState(false)
    // Ticks every second, so markers age even when no new position arrives.
    const now = useNow()
    const mapRef = useRef<L.Map | null>(null)
    const refreshTimer = useRef<ReturnType<typeof setTimeout> | null>(null)

    const loadRoster = useCallback(async (signal?: AbortSignal) => {
        try {
            const fresh = await fetchActiveTrips(signal)
            setTrips((prev) => {
                const next: Record<string, PublicTrip> = {}
                for (const t of fresh) {
                    const ex = prev[t.trip_id]
                    if (ex && ex.latitude != null) {
                        // Keep whichever position is newer (socket pings update
                        // last_location_at to "now"; the roll-call may lag).
                        const exTime = ex.last_location_at ? Date.parse(ex.last_location_at) : 0
                        const frTime = t.last_location_at ? Date.parse(t.last_location_at) : 0
                        const keepEx = exTime >= frTime
                        next[t.trip_id] = keepEx
                            ? {
                                  ...t,
                                  latitude: ex.latitude,
                                  longitude: ex.longitude,
                                  last_location_at: ex.last_location_at,
                              }
                            : t
                    } else {
                        next[t.trip_id] = t
                    }
                }
                return next
            })
            setOffline(false)
        } catch {
            // Backend unreachable / waking up (Render cold start). Keep whatever
            // we last had on screen and surface the honest offline state.
            setOffline(true)
        } finally {
            setLoading(false)
        }
    }, [])

    const scheduleRefresh = useCallback(() => {
        if (refreshTimer.current) return
        refreshTimer.current = setTimeout(() => {
            refreshTimer.current = null
            void loadRoster()
        }, 1800)
    }, [loadRoster])

    // Initial load + socket wiring + reconciliation poll.
    useEffect(() => {
        const ctrl = new AbortController()
        // Initial async fetch — the setState calls happen after the await, not
        // synchronously; the loading flag it flips is the intended sync effect.
        // eslint-disable-next-line react-hooks/set-state-in-effect
        void loadRoster(ctrl.signal)

        const socket = getSocket()

        const onLocation = (data: unknown) => {
            const d = data as Record<string, unknown>
            const id = String(d.trip_id)
            const lat = typeof d.latitude === 'number' ? d.latitude : parseFloat(String(d.latitude))
            const lng =
                typeof d.longitude === 'number' ? d.longitude : parseFloat(String(d.longitude))
            if (!Number.isFinite(lat) || !Number.isFinite(lng)) return
            setTrips((prev) => {
                const ex = prev[id]
                if (!ex) {
                    // A trip we don't know yet (started before the page opened, or
                    // its first fix) — pull a fresh roster shortly.
                    scheduleRefresh()
                    return prev
                }
                return {
                    ...prev,
                    [id]: {
                        ...ex,
                        latitude: lat,
                        longitude: lng,
                        last_location_at: new Date().toISOString(),
                    },
                }
            })
        }

        const onStarted = (data: unknown) => {
            const t = normalizeTrip(data as Record<string, unknown>)
            setTrips((prev) => ({ ...prev, [t.trip_id]: t }))
        }

        const onEnded = (data: unknown) => {
            const id = String((data as Record<string, unknown>).trip_id)
            setTrips((prev) => {
                if (!prev[id]) return prev
                const next = { ...prev }
                delete next[id]
                return next
            })
            setSelectedId((cur) => (cur === id ? null : cur))
        }

        const onPassengers = (data: unknown) => {
            const d = data as Record<string, unknown>
            const id = String(d.trip_id)
            const count =
                typeof d.passenger_count === 'number'
                    ? d.passenger_count
                    : parseInt(String(d.passenger_count), 10)
            if (!Number.isFinite(count)) return
            setTrips((prev) =>
                prev[id] ? { ...prev, [id]: { ...prev[id], passenger_count: count } } : prev,
            )
        }

        socket.on('connect', () => setConnected(true))
        socket.on('disconnect', () => setConnected(false))
        socket.on('connect_error', () => setConnected(false))
        socket.on('location:update', onLocation)
        socket.on('trip:started', onStarted)
        socket.on('trip:ended', onEnded)
        socket.on('trip:passengers', onPassengers)
        socket.connect()

        const poll = setInterval(() => void loadRoster(), 20_000)

        return () => {
            ctrl.abort()
            clearInterval(poll)
            if (refreshTimer.current) clearTimeout(refreshTimer.current)
            socket.off('connect')
            socket.off('disconnect')
            socket.off('connect_error')
            socket.off('location:update', onLocation)
            socket.off('trip:started', onStarted)
            socket.off('trip:ended', onEnded)
            socket.off('trip:passengers', onPassengers)
            socket.disconnect()
        }
    }, [loadRoster, scheduleRefresh])

    const retry = useCallback(() => {
        setLoading(true)
        void loadRoster()
        getSocket().connect()
    }, [loadRoster])

    const located = Object.values(trips).filter((t) => t.latitude != null && t.longitude != null)
    const selected = selectedId ? trips[selectedId] : null
    const points = located.map((t) => [t.latitude as number, t.longitude as number] as [number, number])

    const reporting = located.filter((t) => freshnessOf(t.last_location_at, now) === 'live').length

    const fitAll = () => {
        const map = mapRef.current
        if (!map || points.length === 0) return
        if (points.length === 1) map.setView(points[0], 16)
        else map.fitBounds(points, { padding: [64, 64], maxZoom: 16 })
    }

    return (
        <div className="relative h-[100dvh] w-full overflow-hidden bg-neutral-100">
            <Seo
                title="Live campus map — Mobility Optimization Via Intelligent Operations | FUTA"
                description="See FUTA campus shuttles, cabs and kekes moving in real time. No sign-in needed — the live MovIO map, right in your browser."
                path="/live"
            />

            <MapContainer
                center={SOUTHGATE}
                zoom={18}
                minZoom={16}
                maxZoom={20}
                maxBounds={FUTA_BOUNDS}
                maxBoundsViscosity={1}
                zoomControl={false}
                className="absolute inset-0 z-0 h-full w-full"
                ref={(m) => {
                    mapRef.current = m
                }}
            >
                <TileLayer
                    url="https://tile.openstreetmap.org/{z}/{x}/{y}.png"
                    attribution='&copy; <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a> contributors'
                    maxZoom={19}
                />
                <FitOnce points={points} enabled={!selected} />
                <MapClick onClick={() => setSelectedId(null)} />
                {located.map((t) => (
                    <Marker
                        key={t.trip_id}
                        position={[t.latitude as number, t.longitude as number]}
                        icon={vehicleIcon(
                            asType(t.vehicle_type),
                            freshnessOf(t.last_location_at, now),
                            t.trip_id === selectedId,
                        )}
                        title={t.plate_number}
                        eventHandlers={{ click: () => setSelectedId(t.trip_id) }}
                    />
                ))}
            </MapContainer>

            {/* top bar */}
            <header className="absolute inset-x-0 top-0 z-20 flex items-center justify-between p-3 sm:p-4">
                <div className="flex items-center gap-2">
                    <Link
                        to="/"
                        aria-label="Back to home"
                        className="shadow-float inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-800 hover:bg-neutral-50"
                    >
                        <ArrowLeft className="h-5 w-5" />
                    </Link>
                    <span className="shadow-float inline-flex h-10 items-center gap-2 rounded-full bg-white px-4">
                        <LogoMark className="h-5 w-5" />
                        <span className="text-sm font-semibold">
                            Mov<span className="text-brand-600">IO</span> campus map
                        </span>
                    </span>
                </div>
                <button
                    onClick={fitAll}
                    aria-label="Recenter on vehicles"
                    className="shadow-float inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-800 hover:bg-neutral-50"
                >
                    <Crosshair className="h-5 w-5" />
                </button>
            </header>

            {/* connectivity / status pill */}
            <StatusPill loading={loading} offline={offline} connected={connected} onRetry={retry} />

            {/* bottom panel: selected vehicle, or the summary bar */}
            <div className="absolute inset-x-0 bottom-0 z-20 px-3 pt-3 pb-6 sm:px-4">
                <div className="mx-auto max-w-md">
                    {selected ? (
                        <VehicleCard trip={selected} now={now} onClose={() => setSelectedId(null)} />
                    ) : (
                        <SummaryBar
                            count={located.length}
                            reporting={reporting}
                            loading={loading}
                            offline={offline}
                        />
                    )}
                </div>
            </div>
        </div>
    )
}

// ── Status pill (top center) ────────────────────────────────────────────────

function StatusPill({
    loading,
    offline,
    connected,
    onRetry,
}: {
    loading: boolean
    offline: boolean
    connected: boolean
    onRetry: () => void
}) {
    if (offline) {
        return (
            <div className="absolute inset-x-0 top-16 z-30 flex justify-center px-4 sm:top-20">
                <button
                    onClick={onRetry}
                    className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-float transition hover:bg-neutral-800"
                >
                    <WifiOff className="h-4 w-4 text-accent-400" />
                    Live tracking is offline — tap to retry
                    <RefreshCw className="h-3.5 w-3.5" />
                </button>
            </div>
        )
    }
    if (loading) {
        return (
            <div className="absolute inset-x-0 top-16 z-30 flex justify-center px-4 sm:top-20">
                <span className="inline-flex items-center gap-2 rounded-full bg-white px-4 py-2 text-sm font-medium text-neutral-700 shadow-float">
                    <RefreshCw className="h-4 w-4 animate-spin text-brand-600" />
                    Loading live map…
                </span>
            </div>
        )
    }
    if (!connected) {
        return (
            <div className="absolute inset-x-0 top-16 z-30 flex justify-center px-4 sm:top-20">
                <span className="inline-flex items-center gap-2 rounded-full bg-neutral-900 px-4 py-2 text-sm font-medium text-white shadow-float">
                    <RefreshCw className="h-3.5 w-3.5 animate-spin text-accent-400" />
                    Reconnecting to live feed…
                </span>
            </div>
        )
    }
    return null
}

// ── Summary bar (nothing selected) ──────────────────────────────────────────

function SummaryBar({
    count,
    reporting,
    loading,
    offline,
}: {
    count: number
    reporting: number
    loading: boolean
    offline: boolean
}) {
    let headline: string
    if (offline) headline = 'Live tracking is offline'
    else if (loading) headline = 'Finding active vehicles…'
    else if (count === 0) headline = 'No vehicle active on campus right now'
    else headline = `${count} vehicle${count === 1 ? '' : 's'} on a trip`

    return (
        <div className="shadow-float rounded-2xl bg-white p-4">
            <div className="flex items-baseline justify-between gap-3">
                <p className="truncate text-sm font-semibold">{headline}</p>
                {count > 0 && !offline && (
                    <span className="shrink-0 text-xs text-neutral-500">
                        {reporting} reporting now
                    </span>
                )}
            </div>
            <ul className="mt-3 flex flex-wrap gap-x-5 gap-y-2 border-t border-neutral-200 pt-3 text-xs text-neutral-600">
                {STATES.map((state) => (
                    <li key={state} className="flex items-center gap-1.5">
                        <span className={`fleet-marker fleet-marker--${state} !h-3 !w-3`}>
                            <span className="fleet-marker__body !shadow-none" />
                        </span>
                        {FRESHNESS_LABEL[state]}
                    </li>
                ))}
            </ul>
            {count > 0 && (
                <p className="mt-2 text-xs text-neutral-500">Tap a vehicle for details.</p>
            )}
        </div>
    )
}

// ── Vehicle detail card (a vehicle is selected) ─────────────────────────────

const STATE_TEXT: Record<Freshness, string> = {
    live: 'text-brand-700',
    delayed: 'text-amber-800',
    offline: 'text-neutral-600',
}

function VehicleCard({
    trip,
    now,
    onClose,
}: {
    trip: PublicTrip
    now: number
    onClose: () => void
}) {
    const type = asType(trip.vehicle_type)
    const freshness = freshnessOf(trip.last_location_at, now)
    const occupancy =
        trip.capacity > 0 ? Math.min(1, Math.max(0, trip.passenger_count / trip.capacity)) : 0

    return (
        <div className="shadow-float rounded-2xl bg-white p-5">
            <div className="flex items-start gap-3">
                <span className={`fleet-marker fleet-marker--${freshness} !h-11 !w-11 shrink-0`}>
                    <span
                        className="fleet-marker__body !shadow-none"
                        dangerouslySetInnerHTML={{ __html: vehicleGlyph(type) }}
                    />
                </span>
                <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">
                        {trip.route_name ?? `${TYPE_LABEL[type]} on campus`}
                    </p>
                    <p className="mt-0.5 text-sm text-neutral-600">
                        {TYPE_LABEL[type]}
                        <span className="font-mono"> · {trip.plate_number || '—'}</span>
                    </p>
                </div>
                <button
                    onClick={onClose}
                    aria-label="Close"
                    className="inline-flex h-8 w-8 items-center justify-center rounded-full text-neutral-500 hover:bg-neutral-100"
                >
                    <X className="h-4 w-4" />
                </button>
            </div>

            <div className="mt-4">
                <div className="mb-1.5 flex items-baseline justify-between text-sm">
                    <span className="text-neutral-600">On board</span>
                    <span className="font-mono">
                        {trip.passenger_count}/{trip.capacity}
                    </span>
                </div>
                <div className="bg-neutral-200 h-1.5 overflow-hidden rounded-full">
                    <div
                        className="bg-brand-600 h-full rounded-full transition-all"
                        style={{ width: `${occupancy * 100}%` }}
                    />
                </div>
            </div>

            <p className={`mt-4 text-xs font-medium ${STATE_TEXT[freshness]}`}>
                {FRESHNESS_LABEL[freshness]} · position updated{' '}
                {relativeSeen(trip.last_location_at, now)}
            </p>
        </div>
    )
}

function relativeSeen(iso: string | null, now: number): string {
    if (!iso) return 'never'
    const secs = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
    if (secs <= 1) return 'just now'
    if (secs < 60) return `${secs}s ago`
    return `${Math.floor(secs / 60)}m ago`
}
