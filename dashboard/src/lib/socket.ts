import { io, type Socket } from 'socket.io-client'
import { API_ORIGIN } from './api'
import { getToken } from './auth'

// Single shared connection for the whole app, same "one instance, import it
// wherever needed" pattern as the backend's own pg pool (config/db.ts). The
// backend's socketAuth middleware accepts an optional token and degrades to
// an anonymous connection if it's missing/invalid, so the public events work
// without one. Private events (card reading) need the admin's token.
let socket: Socket | undefined

export function getSocket(): Socket {
    if (!socket) {
        // A function, so every reconnect sends the token as it is NOW.
        socket = io(API_ORIGIN, { auth: (send) => send({ token: getToken() ?? undefined }) })
    }
    return socket
}

// The server learns who a connection is only when it connects, so signing in or out
// drops the connection; the next getSocket() makes a new one with the right token.
export function resetSocket(): void {
    socket?.disconnect()
    socket = undefined
}
