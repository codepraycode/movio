// Small helpers for showing a unit's health report.

// GSM signal quality (AT+CSQ, 0-31) as 0-4 bars. Bands follow the usual reading of CSQ:
// 2-9 marginal, 10-14 OK, 15-19 good, 20+ excellent. 99 means the module can't tell.
export function signalBars(csq: number): 0 | 1 | 2 | 3 | 4 {
    if (csq === 99 || csq < 2) return 0
    if (csq < 10) return 1
    if (csq < 15) return 2
    if (csq < 20) return 3
    return 4
}

export function formatUptime(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    if (hours < 48) return `${hours}h ${minutes % 60}m`
    return `${Math.floor(hours / 24)}d ${hours % 24}h`
}
