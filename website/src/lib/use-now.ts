import { useEffect, useState } from 'react'

// The current time, refreshed on a timer, so ages like "12s ago" and the
// live/delayed/offline state keep moving even when no new data arrives.
export function useNow(intervalMs = 1000): number {
    const [now, setNow] = useState(() => Date.now())

    useEffect(() => {
        const timer = setInterval(() => setNow(Date.now()), intervalMs)
        return () => clearInterval(timer)
    }, [intervalMs])

    return now
}
