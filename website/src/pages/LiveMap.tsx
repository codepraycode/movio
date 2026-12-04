import { useCallback, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import { MapContainer, TileLayer, Marker, Circle, useMap, useMapEvents } from 'react-leaflet'
import L from 'leaflet'
import 'leaflet/dist/leaflet.css'
import {
    ArrowLeft,
    Crosshair,
    LocateFixed,
    MapPinOff,
    RefreshCw,
    TriangleAlert,
    WifiOff,
    X,
} from 'lucide-react'
import { LogoMark } from '@/components/Logo'
import { Seo } from '@/components/Seo'
import { fetchActiveTrips, normalizeTrip, type PublicTrip } from '@/lib/track-api'
import { getSocket } from '@/lib/socket'
import { FRESHNESS_LABEL, freshnessOf, type Freshness } from '@/lib/freshness'
import { useNow } from '@/lib/use-now'
import {
    distanceMetres,
    distanceToCampusMetres,
    formatCoords,
    formatDistance,
    isOnCampus,
} from '@/lib/geo'
import { useUserLocation, type LocationStatus, type UserPosition } from '@/lib/use-user-location'
import { vehicleGlyph, vehicleIcon, type VehicleType } from '@/lib/vehicle-marker'
import { GlideMarker } from '@/components/GlideMarker'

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

// "You are here". Blue, because nothing else on the map is.
const USER_ICON = L.divIcon({
    html: '<span class="user-dot"></span>',
    className: '',
    iconSize: [20, 20],
    iconAnchor: [10, 10],
})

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

    // A trip with no GPS fix yet can't be drawn; one off campus (outside the fence) can't be
    // seen (the map can't scroll there). Both are still counted and listed in the
    // summary, so a vehicle never just silently goes missing.
    const allTrips = Object.values(trips)
    const located = allTrips.filter((t) => t.latitude != null && t.longitude != null)
    const onMap = located.filter((t) => isOnCampus(t.latitude as number, t.longitude as number))
    const offCampus = located.filter((t) => !onMap.includes(t))
    const waitingForGps = allTrips.length - located.length
    const selected = selectedId ? (trips[selectedId] ?? null) : null
    const points = onMap.map((t) => [t.latitude as number, t.longitude as number] as [number, number])

    const reporting = located.filter((t) => freshnessOf(t.last_location_at, now) === 'live').length

    const fitAll = () => {
        const map = mapRef.current
        if (!map || points.length === 0) return
        if (points.length === 1) map.setView(points[0], 16)
        else map.fitBounds(points, { padding: [64, 64], maxZoom: 16 })
    }

    // The visitor's own position. Asked for only when they tap the locate button.
    const me = useUserLocation()
    const [noticeDismissed, setNoticeDismissed] = useState(false)
    // True between tapping the button and the first position arriving: fly there once.
    const flyWhenReady = useRef(false)
    const meOnCampus = me.position ? isOnCampus(me.position.lat, me.position.lng) : false

    useEffect(() => {
        if (!flyWhenReady.current || !me.position) return
        flyWhenReady.current = false
        if (isOnCampus(me.position.lat, me.position.lng)) {
            mapRef.current?.flyTo([me.position.lat, me.position.lng], 18)
        }
    }, [me.position])

    const locate = () => {
        setNoticeDismissed(false)
        if (me.status === 'ready' && me.position) {
            if (meOnCampus) mapRef.current?.flyTo([me.position.lat, me.position.lng], 18)
            return // off campus: the notice already says so, and the map can't go there
        }
        flyWhenReady.current = true
        me.start()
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
                {me.position && meOnCampus && (
                    <>
                        <Circle
                            center={[me.position.lat, me.position.lng]}
                            radius={me.position.accuracy}
                            pathOptions={{ color: '#2563eb', weight: 1, fillOpacity: 0.12 }}
                            interactive={false}
                        />
                        <Marker
                            position={[me.position.lat, me.position.lng]}
                            icon={USER_ICON}
                            interactive={false}
                            zIndexOffset={-500} // vehicles stay on top of you
                        />
                    </>
                )}
                {onMap.map((t) => (
                    <GlideMarker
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
                <div className="flex items-center gap-2">
                    <button
                        onClick={locate}
                        aria-label="Show my location"
                        className={`shadow-float inline-flex h-10 w-10 items-center justify-center rounded-full hover:bg-neutral-50 ${
                            me.status === 'ready'
                                ? 'bg-white text-blue-600'
                                : 'bg-white text-neutral-800'
                        }`}
                    >
                        {me.status === 'locating' ? (
                            <RefreshCw className="h-5 w-5 animate-spin" />
                        ) : (
                            <LocateFixed className="h-5 w-5" />
                        )}
                    </button>
                    <button
                        onClick={fitAll}
                        aria-label="Recenter on vehicles"
                        className="shadow-float inline-flex h-10 w-10 items-center justify-center rounded-full bg-white text-neutral-800 hover:bg-neutral-50"
                    >
                        <Crosshair className="h-5 w-5" />
                    </button>
                </div>
            </header>

            {/* connectivity / status pill */}
            <StatusPill loading={loading} offline={offline} connected={connected} onRetry={retry} />

            {/* where you are: only says something when there is something to say */}
            {!noticeDismissed && (
                <LocationNotice
                    status={me.status}
                    position={me.position}
                    onDismiss={() => setNoticeDismissed(true)}
                />
            )}

            {/* bottom panel: selected vehicle, or the summary bar */}
            <div className="absolute inset-x-0 bottom-0 z-20 px-3 pt-3 pb-6 sm:px-4">
                <div className="mx-auto max-w-md">
                    {selected ? (
                        <VehicleCard
                            trip={selected}
                            now={now}
                            me={me.position}
                            onClose={() => setSelectedId(null)}
                        />
                    ) : (
                        <SummaryBar
                            count={allTrips.length}
                            reporting={reporting}
                            waitingForGps={waitingForGps}
                            offCampus={offCampus}
                            me={me.position}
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

// ── Location notice (top, under the status pill) ───────────────────────────

function LocationNotice({
    status,
    position,
    onDismiss,
}: {
    status: LocationStatus
    position: UserPosition | null
    onDismiss: () => void
}) {
    let title: string | null = null
    let text: string | null = null
    let tone: 'info' | 'warn' = 'info'

    if (status === 'locating') {
        text = 'Finding your location…'
    } else if (status === 'denied') {
        title = 'Location is turned off'
        text =
            'MovIO uses it to show where you are on the campus map, how far each vehicle is from you, and to tell you when you are off campus. Allow location for this site in your browser settings, then tap the locate button again.'
        tone = 'warn'
    } else if (status === 'unavailable') {
        text = "Couldn't work out where you are. Check that location is turned on, then try again."
        tone = 'warn'
    } else if (status === 'unsupported') {
        text = "This browser can't share your location."
        tone = 'warn'
    } else if (status === 'ready' && position && !isOnCampus(position.lat, position.lng)) {
        const away = formatDistance(distanceToCampusMetres(position.lat, position.lng))
        text = `You're off campus · ${away} from the campus premises.`
        tone = 'warn'
    }
    if (!text) return null

    const Icon = status === 'ready' ? MapPinOff : status === 'locating' ? RefreshCw : TriangleAlert
    return (
        <div className="absolute inset-x-0 top-28 z-30 flex justify-center px-4 sm:top-32">
            <p
                role="status"
                className={`shadow-float flex max-w-md items-start gap-2 rounded-2xl px-4 py-2.5 text-sm font-medium ${
                    tone === 'warn' ? 'bg-accent-400/95 text-neutral-900' : 'bg-white text-neutral-700'
                }`}
            >
                <Icon
                    className={`mt-0.5 h-4 w-4 shrink-0 ${status === 'locating' ? 'animate-spin text-brand-600' : ''}`}
                    aria-hidden="true"
                />
                <span>
                    {title && <strong className="block">{title}</strong>}
                    {text}
                </span>
                {status !== 'locating' && (
                    <button
                        onClick={onDismiss}
                        aria-label="Dismiss"
                        className="-mr-1 ml-1 inline-flex h-5 w-5 shrink-0 items-center justify-center rounded-full hover:bg-black/10"
                    >
                        <X className="h-3.5 w-3.5" />
                    </button>
                )}
            </p>
        </div>
    )
}

/** "You" line for the summary bar: on or off campus, plus the coordinates. */
function MeLine({ me }: { me: UserPosition }) {
    const onCampus = isOnCampus(me.lat, me.lng)
    return (
        <div className="mt-3 border-t border-neutral-200 pt-3 text-xs">
            <p className="flex items-center gap-1.5 font-medium text-neutral-800">
                <span className="inline-block h-2.5 w-2.5 rounded-full border-2 border-white bg-blue-600 shadow-sm ring-1 ring-blue-600/30" />
                {onCampus
                    ? "You're on campus"
                    : `You're off campus · ${formatDistance(distanceToCampusMetres(me.lat, me.lng))} from the campus premises`}
            </p>
            <p className="mt-0.5 font-mono text-neutral-500">
                {formatCoords(me.lat, me.lng)} · ±{Math.round(me.accuracy)} m
            </p>
        </div>
    )
}

// ── Summary bar (nothing selected) ──────────────────────────────────────────

function SummaryBar({
    count,
    reporting,
    waitingForGps,
    offCampus,
    me,
    loading,
    offline,
}: {
    count: number
    reporting: number
    waitingForGps: number
    offCampus: PublicTrip[]
    me: UserPosition | null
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
            {waitingForGps > 0 && (
                <p className="mt-2 text-xs text-neutral-500">
                    {waitingForGps} vehicle{waitingForGps === 1 ? '' : 's'} waiting for a GPS fix.
                </p>
            )}
            {offCampus.length > 0 && (
                <div className="bg-accent-400/20 mt-2 rounded-lg px-3 py-2 text-xs text-neutral-800">
                    <p className="flex items-center gap-1.5 font-medium">
                        <TriangleAlert className="h-3.5 w-3.5" aria-hidden="true" />
                        Off campus right now:
                    </p>
                    <ul className="mt-1 space-y-0.5 font-mono text-neutral-600">
                        {offCampus.map((t) => (
                            <li key={t.trip_id}>
                                {t.plate_number || '—'} · {formatCoords(t.latitude as number, t.longitude as number)}
                            </li>
                        ))}
                    </ul>
                </div>
            )}
            {me && <MeLine me={me} />}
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
    me,
    onClose,
}: {
    trip: PublicTrip
    now: number
    me: UserPosition | null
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

            {trip.replay_of ? (
                // A replay of a recorded trip: nothing to catch or board, so no live details.
                <p className="mt-4 rounded-xl bg-neutral-100 px-4 py-3 text-sm text-neutral-700">
                    <span className="font-medium">Recorded trip</span> ·{' '}
                    {formatRecorded(trip.replay_of)}
                </p>
            ) : (
                <>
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
                </>
            )}
            {trip.latitude != null && trip.longitude != null && (
                <p className="mt-1 text-xs text-neutral-500">
                    <span className="font-mono">{formatCoords(trip.latitude, trip.longitude)}</span>
                    {me &&
                        ` · ${formatDistance(
                            distanceMetres(me.lat, me.lng, trip.latitude, trip.longitude)
                        )} from you`}
                </p>
            )}
        </div>
    )
}

// "4 Dec, 08:15": when the replayed trip was recorded, in the visitor's time zone.
function formatRecorded(iso: string): string {
    const d = new Date(iso)
    const day = d.toLocaleDateString([], { day: 'numeric', month: 'short' })
    return `${day}, ${d.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })}`
}

function relativeSeen(iso: string | null, now: number): string {
    if (!iso) return 'never'
    const secs = Math.max(0, Math.round((now - Date.parse(iso)) / 1000))
    if (secs <= 1) return 'just now'
    if (secs < 60) return `${secs}s ago`
    return `${Math.floor(secs / 60)}m ago`
}
