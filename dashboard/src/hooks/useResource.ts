import { useCallback, useEffect, useRef, useState } from 'react'

// "Load this, keep it, tell me if it failed" - the pattern every page needs.
// `load` must be stable (a module function, or wrapped in useCallback). When it
// changes (e.g. another report grouping), `data` is null until the new result
// arrives, so old rows are never shown under a new heading.
export function useResource<T>(load: () => Promise<T>, errorMessage: string) {
    const [result, setResult] = useState<{ load: () => Promise<T>; data: T } | null>(null)
    const [error, setError] = useState<string | null>(null)
    // Requests are numbered so a slow, older answer can't overwrite a newer one.
    // (Only *answered* requests count: on a slow server, a poll must not cancel
    // the one still in flight, or nothing would ever show.)
    const issued = useRef(0)
    const answered = useRef(0)

    const refresh = useCallback(async () => {
        const request = ++issued.current
        try {
            const data = await load()
            if (request < answered.current) return
            answered.current = request
            setResult({ load, data })
            setError(null)
        } catch {
            if (request < answered.current) return
            answered.current = request
            setError(errorMessage)
        }
    }, [load, errorMessage])

    useEffect(() => {
        // setTimeout(…, 0) defers the initial call off the effect's synchronous
        // call stack - calling a setState-triggering function directly in an
        // effect body risks cascading renders (react-hooks/set-state-in-effect).
        const initial = setTimeout(refresh, 0)
        return () => clearTimeout(initial)
    }, [refresh])

    return { data: result?.load === load ? result.data : null, error, refresh }
}
