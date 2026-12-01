import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { FleetContext } from './fleet-context'
import {
    getActiveTrips,
    getComplaints,
    type ActiveTrip,
    type LocationUpdateEvent,
    type PassengerUpdateEvent,
} from '../lib/api'
import { getSocket } from '../lib/socket'

// Positions, passengers and trip start/end arrive live over the socket. This
// poll only reconciles anything missed while the connection was down.
const TRIPS_POLL_MS = 20_000
const COMPLAINTS_POLL_MS = 60_000

// A poll can answer with an older position than the socket already delivered;
// keep whichever is newer so a marker never jumps backwards.
function keepNewerPositions(previous: ActiveTrip[] | null, fresh: ActiveTrip[]): ActiveTrip[] {
    return fresh.map((trip) => {
        const known = previous?.find((t) => t.trip_id === trip.trip_id)
        if (!known?.last_location_at) return trip
        const knownTime = Date.parse(known.last_location_at)
        const freshTime = trip.last_location_at ? Date.parse(trip.last_location_at) : 0
        if (knownTime <= freshTime) return trip
        return {
            ...trip,
            latitude: known.latitude,
            longitude: known.longitude,
            last_location_at: known.last_location_at,
        }
    })
}

// One copy of the live fleet for the whole dashboard, so the status strip stays
// current on every page (design brief: don't lose sight of the fleet).
export function FleetProvider({ children }: { children: ReactNode }) {
    const [trips, setTrips] = useState<ActiveTrip[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [connected, setConnected] = useState(false)
    const [complaintCounts, setComplaintCounts] = useState<{
        service: number
        deletion: number
    } | null>(null)

    const refreshTrips = useCallback(async () => {
        try {
            const fresh = await getActiveTrips()
            setTrips((previous) => keepNewerPositions(previous, fresh))
            setError(null)
        } catch {
            setError('Could not load live trip data.')
        }
    }, [])

    const refreshComplaints = useCallback(async () => {
        try {
            // Account-deletion requests share the table but are handled in Settings.
            const [open, underReview] = await Promise.all([
                getComplaints('open'),
                getComplaints('under_review'),
            ])
            setComplaintCounts({
                service: open.filter((c) => c.category === 'complaint').length,
                deletion: [...open, ...underReview].filter((c) => c.category === 'account_deletion')
                    .length,
            })
        } catch {
            setComplaintCounts(null) // show "unknown" rather than an old count
        }
    }, [])

    useEffect(() => {
        const initialTrips = setTimeout(refreshTrips, 0)
        const initialComplaints = setTimeout(refreshComplaints, 0)
        const tripsPoll = setInterval(refreshTrips, TRIPS_POLL_MS)
        const complaintsPoll = setInterval(refreshComplaints, COMPLAINTS_POLL_MS)

        const socket = getSocket()
        const onConnect = () => {
            setConnected(true)
            refreshTrips() // catch up on whatever happened while disconnected
        }
        const onDisconnect = () => setConnected(false)

        const onLocation = (update: LocationUpdateEvent) => {
            setTrips((previous) => {
                if (!previous) return previous
                if (!previous.some((t) => t.trip_id === update.trip_id)) {
                    setTimeout(refreshTrips, 0) // a trip we haven't loaded yet
                    return previous
                }
                return previous.map((t) =>
                    t.trip_id === update.trip_id
                        ? {
                              ...t,
                              latitude: update.latitude,
                              longitude: update.longitude,
                              last_location_at: update.recorded_at,
                          }
                        : t
                )
            })
        }
        const onStarted = (trip: ActiveTrip) => {
            setTrips((previous) =>
                previous ? [trip, ...previous.filter((t) => t.trip_id !== trip.trip_id)] : previous
            )
        }
        const onEnded = ({ trip_id }: { trip_id: string }) => {
            setTrips((previous) => previous?.filter((t) => t.trip_id !== trip_id) ?? previous)
        }
        const onPassengers = ({ trip_id, passenger_count }: PassengerUpdateEvent) => {
            setTrips(
                (previous) =>
                    previous?.map((t) => (t.trip_id === trip_id ? { ...t, passenger_count } : t)) ??
                    previous
            )
        }

        socket.on('connect', onConnect)
        socket.on('disconnect', onDisconnect)
        socket.on('location:update', onLocation)
        socket.on('trip:started', onStarted)
        socket.on('trip:ended', onEnded)
        socket.on('trip:passengers', onPassengers)
        // The shared socket may already be connected (e.g. after signing in again).
        const alreadyConnected = setTimeout(() => setConnected(socket.connected), 0)

        return () => {
            clearTimeout(initialTrips)
            clearTimeout(initialComplaints)
            clearTimeout(alreadyConnected)
            clearInterval(tripsPoll)
            clearInterval(complaintsPoll)
            socket.off('connect', onConnect)
            socket.off('disconnect', onDisconnect)
            socket.off('location:update', onLocation)
            socket.off('trip:started', onStarted)
            socket.off('trip:ended', onEnded)
            socket.off('trip:passengers', onPassengers)
        }
    }, [refreshTrips, refreshComplaints])

    return (
        <FleetContext.Provider
            value={{
                trips,
                error,
                connected,
                openComplaints: complaintCounts?.service ?? null,
                deletionRequests: complaintCounts?.deletion ?? null,
                refreshTrips,
                refreshComplaints,
            }}
        >
            {children}
        </FleetContext.Provider>
    )
}
