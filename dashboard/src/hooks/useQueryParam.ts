import { useSearchParams } from 'react-router-dom'

// A tab or selection kept in the address bar, so it survives a reload and can be
// linked to. An unknown value falls back to the first allowed one.
export function useQueryParam<T extends string>(name: string, allowed: readonly T[]) {
    const [params, setParams] = useSearchParams()
    const raw = params.get(name) as T | null
    const value = raw && allowed.includes(raw) ? raw : allowed[0]
    const set = (next: T) => {
        const updated = new URLSearchParams(params)
        updated.set(name, next)
        setParams(updated, { replace: true })
    }
    return [value, set] as const
}
