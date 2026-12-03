import { useSyncExternalStore } from 'react'

// True while the browser matches a CSS media query, and re-renders when that changes.
// Used where the phone layout needs different markup, not just different classes.
export function useMediaQuery(query: string): boolean {
    return useSyncExternalStore(
        (onChange) => {
            const list = window.matchMedia(query)
            list.addEventListener('change', onChange)
            return () => list.removeEventListener('change', onChange)
        },
        () => window.matchMedia(query).matches,
        () => false
    )
}

// Tailwind's `sm` and `lg` breakpoints. Below `sm` is a phone; below `lg` the layout is
// the phone one (bottom navigation, bottom sheets).
export const useIsSmUp = () => useMediaQuery('(min-width: 640px)')
export const useIsLgUp = () => useMediaQuery('(min-width: 1024px)')
