import { useEffect, useState } from 'react'
import { getSocket } from '../lib/socket'

// Whether the live (Socket.io) connection is up right now. Pages keep working without it
// (they reload on a timer), so this only decides what the "Live" badge says.
export function useSocketLive(): boolean {
    const [live, setLive] = useState(() => getSocket().connected)
    useEffect(() => {
        const socket = getSocket()
        const up = () => setLive(true)
        const down = () => setLive(false)
        socket.on('connect', up)
        socket.on('disconnect', down)
        // It may have connected between the first render and now.
        const check = setTimeout(() => setLive(socket.connected), 0)
        return () => {
            clearTimeout(check)
            socket.off('connect', up)
            socket.off('disconnect', down)
        }
    }, [])
    return live
}
