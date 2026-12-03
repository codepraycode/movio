import { useEffect } from 'react'
import { getSocket } from '../lib/socket'

// A unit's health report arrives on the admins-only socket room. Like the card
// screen, the event just means "look again": the page reloads from the REST API.
export function useDeviceHealth(refresh: () => void) {
    useEffect(() => {
        const socket = getSocket()
        socket.on('device:health', refresh)
        return () => {
            socket.off('device:health', refresh)
        }
    }, [refresh])
}
