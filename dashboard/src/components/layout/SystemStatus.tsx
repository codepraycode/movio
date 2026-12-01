import { useCallback, useEffect, useState } from 'react'
import {
    CheckCircle2,
    CircleDashed,
    Clock,
    RefreshCw,
    TriangleAlert,
    XCircle,
    type LucideIcon,
} from 'lucide-react'
import { API_ORIGIN } from '../../lib/api'
import { formatClock } from '../../lib/format'
import { IconButton } from '../ui/Button'
import { cn } from '../../lib/cn'

const POLL_INTERVAL_MS = 30_000
// Render's free tier can take a while to answer after sleeping.
const TIMEOUT_MS = 10_000

type State = 'checking' | 'ok' | 'degraded' | 'slow' | 'down'

interface HealthBody {
    status: string
    uptime_seconds: number
    checks: { database: { status: string; latency_ms: number } }
}

const STATUS_META: Record<State, { className: string; icon: LucideIcon; label: string }> = {
    checking: { className: 'text-on-surface-variant', icon: CircleDashed, label: 'Checking…' },
    ok: { className: 'text-primary', icon: CheckCircle2, label: 'All systems normal' },
    degraded: { className: 'text-warning', icon: TriangleAlert, label: 'Partly degraded' },
    slow: { className: 'text-warning', icon: Clock, label: 'Server is slow to answer' },
    down: { className: 'text-error', icon: XCircle, label: 'Server unreachable' },
}

export function SystemStatus() {
    const [state, setState] = useState<State>('checking')
    const [health, setHealth] = useState<HealthBody | null>(null)
    const [lastChecked, setLastChecked] = useState<Date | null>(null)
    const [isChecking, setIsChecking] = useState(false)

    const check = useCallback(async () => {
        setIsChecking(true)
        const controller = new AbortController()
        const timeout = setTimeout(() => controller.abort(), TIMEOUT_MS)

        try {
            const response = await fetch(`${API_ORIGIN}/health`, { signal: controller.signal })
            const body = (await response.json()) as HealthBody
            setHealth(body)
            setState(body.status === 'ok' ? 'ok' : 'degraded')
        } catch (err) {
            setHealth(null)
            // AbortError means our own timeout fired with no response yet (likely
            // a cold start) - anything else is a real connection failure.
            setState((err as Error).name === 'AbortError' ? 'slow' : 'down')
        } finally {
            clearTimeout(timeout)
            setLastChecked(new Date())
            setIsChecking(false)
        }
    }, [])

    useEffect(() => {
        // Deferred off the effect's synchronous call stack, as in useResource.
        const initial = setTimeout(check, 0)
        const interval = setInterval(check, POLL_INTERVAL_MS)
        return () => {
            clearTimeout(initial)
            clearInterval(interval)
        }
    }, [check])

    const meta = STATUS_META[state]
    const Icon = meta.icon

    return (
        <div className="border-outline-variant bg-surface-lowest flex items-center gap-2.5 rounded-xl border py-2 pr-1.5 pl-3">
            <Icon className={cn('h-4 w-4 shrink-0', meta.className)} aria-hidden="true" />
            <div role="status" className="min-w-0 flex-1">
                <p className="truncate text-xs font-medium">{meta.label}</p>
                <p className="text-on-surface-variant truncate font-mono text-[11px]">
                    {health ? `db ${health.checks.database.latency_ms} ms` : 'db —'}
                    {lastChecked && ` · ${formatClock(lastChecked)}`}
                </p>
            </div>
            <IconButton
                icon={RefreshCw}
                label="Check server status now"
                onClick={check}
                disabled={isChecking}
            />
        </div>
    )
}
