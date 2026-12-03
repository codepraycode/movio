// `now` can be passed in by components that re-render on a timer (see useNow).
export function timeAgo(iso: string | Date, now: number = Date.now()): string {
    const date = typeof iso === 'string' ? new Date(iso) : iso
    const seconds = Math.max(0, Math.floor((now - date.getTime()) / 1000))

    if (seconds < 60) return `${seconds}s ago`
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m ago`
    const hours = Math.floor(minutes / 60)
    if (hours < 24) return `${hours}h ago`
    const days = Math.floor(hours / 24)
    return `${days}d ago`
}

export function formatDuration(startIso: string | Date, now: number = Date.now()): string {
    const start = typeof startIso === 'string' ? new Date(startIso) : startIso
    const minutes = Math.max(0, Math.floor((now - start.getTime()) / 60000))

    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    return `${hours}h ${minutes % 60}m`
}

// Same m/h formatting as formatDuration, but for a trip whose end_time is
// already known (a completed trip) rather than ticking against Date.now().
export function formatElapsed(startIso: string | Date, endIso: string | Date): string {
    const start = typeof startIso === 'string' ? new Date(startIso) : startIso
    const end = typeof endIso === 'string' ? new Date(endIso) : endIso
    const minutes = Math.max(0, Math.floor((end.getTime() - start.getTime()) / 60000))

    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    return `${hours}h ${minutes % 60}m`
}

export function formatClock(iso: string | Date): string {
    const date = typeof iso === 'string' ? new Date(iso) : iso
    return date.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })
}

// "12 Nov, 14:05" - enough to place a trip or complaint without a full date.
export function formatDateTime(iso: string | Date): string {
    const date = typeof iso === 'string' ? new Date(iso) : iso
    return date.toLocaleString([], {
        day: 'numeric',
        month: 'short',
        hour: '2-digit',
        minute: '2-digit',
    })
}

export const formatNumber = (value: number, digits = 0) =>
    value.toLocaleString('en-NG', { maximumFractionDigits: digits })

export const formatNaira = (value: number) => `₦${formatNumber(value)}`

// Reports send Nigerian calendar days as "2026-11-12": show them as written.
export const formatDay = (day: string) =>
    new Date(day).toLocaleDateString([], { day: 'numeric', month: 'short', timeZone: 'UTC' })

export const formatMinutes = (minutes: number) =>
    minutes < 60
        ? `${Math.round(minutes)}m`
        : `${Math.floor(minutes / 60)}h ${Math.round(minutes % 60)}m`

// "3 of 12 (25%)"; no percentage when there is nothing to divide by.
export const formatShare = (part: number, whole: number) =>
    whole > 0
        ? `${formatNumber(part)} of ${formatNumber(whole)} (${Math.round((part / whole) * 100)}%)`
        : formatNumber(part)
