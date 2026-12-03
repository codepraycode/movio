import { useCallback, useEffect, useState } from 'react'
import { getEnrolSession, type EnrolEndReason, type EnrolSession } from '../lib/api'
import { getSocket } from '../lib/socket'
import { useAutoRefresh } from './useAutoRefresh'
import { useResource } from './useResource'

// How often to ask when the live (Socket.io) connection is down.
const POLL_MS = 3000

interface EndedEvent {
    session_id: string
    reason: EnrolEndReason
}

// A card-reading session, kept current. The counts always come from the server's
// database (a reload or a restart loses nothing); the private socket room only says
// "something changed, look again". While the socket is down the page asks every 3 s.
export function useEnrolSession(sessionId: string | null) {
    const load = useCallback(
        () => (sessionId ? getEnrolSession(sessionId) : Promise.resolve(null)),
        [sessionId]
    )
    const { data, error, refresh } = useResource<EnrolSession | null>(
        load,
        'Could not load the reading session.'
    )
    const [live, setLive] = useState(false) // joined the session's private room
    const [endedBy, setEndedBy] = useState<EnrolEndReason | null>(null)

    useEffect(() => {
        if (!sessionId) return
        const socket = getSocket()
        // Only an admin's token gets into the room (the server checks again).
        const join = () => {
            socket.emit('enrol:join', sessionId, (reply: { ok: boolean }) => {
                setLive(reply.ok)
                if (reply.ok) refresh() // anything that happened before we joined
            })
        }
        const onTap = (tap: { session_id: string }) => {
            if (tap.session_id === sessionId) refresh()
        }
        const onEnded = (event: EndedEvent) => {
            if (event.session_id !== sessionId) return
            setEndedBy(event.reason)
            refresh()
        }
        const onDisconnect = () => setLive(false)

        socket.on('connect', join)
        socket.on('disconnect', onDisconnect)
        socket.on('enrol:tap', onTap)
        socket.on('enrol:ended', onEnded)
        if (socket.connected) join()
        return () => {
            socket.off('connect', join)
            socket.off('disconnect', onDisconnect)
            socket.off('enrol:tap', onTap)
            socket.off('enrol:ended', onEnded)
        }
    }, [sessionId, refresh])

    const over = data?.ended_at != null
    useAutoRefresh(refresh, live || over || !sessionId ? null : POLL_MS)

    return { session: data, error, refresh, live, over, endedBy }
}
