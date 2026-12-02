import { useCallback, useEffect, useRef, useState } from 'react'

// Where the visitor is, from the browser. Asking is always the visitor's choice: the
// browser's prompt only appears after they tap the locate button, except when they
// have already said yes on this site before, which is picked up quietly.
//
// The browser only gives a position on https or localhost. The site is served over
// https, so that holds in production.

export type LocationStatus =
    | 'idle' // not asked
    | 'locating' // asked, waiting for the first position
    | 'ready' // have a position
    | 'denied' // the visitor said no, or blocked it in the browser
    | 'unavailable' // allowed, but the device could not work out where it is
    | 'unsupported' // this browser has no geolocation

export interface UserPosition {
    lat: number
    lng: number
    /** Radius, in metres, within which the device says it probably is. */
    accuracy: number
    at: number
}

export function useUserLocation() {
    const [status, setStatus] = useState<LocationStatus>(() =>
        'geolocation' in navigator ? 'idle' : 'unsupported'
    )
    const [position, setPosition] = useState<UserPosition | null>(null)
    const watchId = useRef<number | null>(null)
    const hasFix = useRef(false)

    const stop = useCallback(() => {
        if (watchId.current !== null) navigator.geolocation.clearWatch(watchId.current)
        watchId.current = null
    }, [])

    const start = useCallback(() => {
        if (!('geolocation' in navigator)) return
        stop()
        setStatus(hasFix.current ? 'ready' : 'locating')
        watchId.current = navigator.geolocation.watchPosition(
            (p) => {
                hasFix.current = true
                setPosition({
                    lat: p.coords.latitude,
                    lng: p.coords.longitude,
                    accuracy: p.coords.accuracy,
                    at: p.timestamp,
                })
                setStatus('ready')
            },
            (error) => {
                if (error.code === error.PERMISSION_DENIED) {
                    stop()
                    setStatus('denied')
                } else if (!hasFix.current) {
                    // A timeout after a good fix is ignored: the last position still stands.
                    setStatus('unavailable')
                }
            },
            { enableHighAccuracy: true, maximumAge: 5_000, timeout: 20_000 }
        )
    }, [stop])

    // If the visitor already allowed location for this site, start without asking again.
    useEffect(() => {
        let cancelled = false
        navigator.permissions
            ?.query({ name: 'geolocation' })
            .then((result) => {
                if (!cancelled && result.state === 'granted') start()
            })
            .catch(() => {
                // Some browsers cannot answer; the locate button still works.
            })
        return () => {
            cancelled = true
            stop()
        }
    }, [start, stop])

    return { status, position, start, stop }
}
