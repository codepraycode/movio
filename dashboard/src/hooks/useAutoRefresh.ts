import { useEffect } from 'react'
import { getSocket } from '../lib/socket'

const TRIP_EVENTS = ['trip:started', 'trip:ended', 'trip:passengers'] as const

// Reloads on a timer, and at once when a trip starts, ends or someone taps.
export function useAutoRefresh(refresh: () => void, intervalMs: number | null) {
    useEffect(() => {
        if (intervalMs === null) return
        const timer = setInterval(refresh, intervalMs)
        const socket = getSocket()
        TRIP_EVENTS.forEach((event) => socket.on(event, refresh))
        return () => {
            clearInterval(timer)
            TRIP_EVENTS.forEach((event) => socket.off(event, refresh))
        }
    }, [refresh, intervalMs])
}
