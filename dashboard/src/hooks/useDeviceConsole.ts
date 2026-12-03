import { useCallback, useEffect, useRef, useState } from 'react'
import { getDeviceCommands, getDeviceDiag, type DiagLine } from '../lib/api'
import { getSocket } from '../lib/socket'
import { useResource } from './useResource'

const KEEP_LINES = 300
const POLL_MS = 5000

// One unit's remote-check console: its recent commands and the lines it sent back.
// Socket events only mean "look again" (like the card screen): the lines are fetched from
// the REST API, newer than the last one we hold, so a missed event costs nothing, and a
// 5 s poll covers a socket that is down.
export function useDeviceConsole(deviceId: string, enabled = true) {
    // A unit that is not registered has no checks to load.
    const loadCommands = useCallback(
        () => (enabled ? getDeviceCommands(deviceId) : Promise.resolve([])),
        [deviceId, enabled]
    )
    const commands = useResource(loadCommands, 'Could not load the unit’s checks.')
    const [lines, setLines] = useState<DiagLine[]>([])
    const lastId = useRef<number | null>(null)

    const refreshLines = useCallback(async () => {
        try {
            const since = lastId.current
            const got = await getDeviceDiag(deviceId, since)
            if (got.length === 0) return
            lastId.current = got[got.length - 1].diag_id
            setLines((old) => (since === null ? got : [...old, ...got]).slice(-KEEP_LINES))
        } catch {
            // The next poll tries again.
        }
    }, [deviceId])

    const { refresh: refreshCommands } = commands
    const refresh = useCallback(() => {
        void refreshCommands()
        void refreshLines()
    }, [refreshCommands, refreshLines])

    useEffect(() => {
        if (!enabled) return
        const first = setTimeout(refresh, 0)
        const timer = setInterval(refresh, POLL_MS)
        const socket = getSocket()
        socket.on('device:diag', refresh)
        socket.on('device:command', refresh)
        return () => {
            clearTimeout(first)
            clearInterval(timer)
            socket.off('device:diag', refresh)
            socket.off('device:command', refresh)
        }
    }, [refresh, enabled])

    return { commands: commands.data, error: commands.error, lines, refresh }
}
