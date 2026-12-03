import { useEffect, useState } from 'react'
import { getSimulator } from '../lib/api'

// Asked once per page load: the switch is a server setting, it doesn't change while
// the dashboard is open. An error (old backend without the route) counts as "off".
let answer: Promise<boolean> | null = null

export function useSimulatorEnabled(): boolean {
    const [enabled, setEnabled] = useState(false)
    useEffect(() => {
        answer ??= getSimulator()
            .then((state) => state.enabled)
            .catch(() => false)
        let live = true
        void answer.then((on) => live && setEnabled(on))
        return () => {
            live = false
        }
    }, [])
    return enabled
}
