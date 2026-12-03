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

// The received signal strength (RSSI) that a CSQ number stands for, by the standard AT+CSQ
// table (3GPP TS 27.007): 0 is -113 dBm or less, 1 is -111, then 2 dBm per step up to 30 (-53),
// and 31 is -51 dBm or better. 99 = not known. So the value is exact except at the two ends.
// It is a received-strength estimate made by the modem, not a measurement of data speed.
export function csqToDbm(csq: number): number | null {
    if (csq === 99 || csq < 0 || csq > 31) return null
    return -113 + 2 * csq
}

export function formatDbm(csq: number): string {
    const dbm = csqToDbm(csq)
    if (dbm === null) return 'Unknown'
    // A proper minus sign, and "≤" / "≥" where the number is only a limit.
    const limit = csq === 0 ? '≤ ' : csq === 31 ? '≥ ' : ''
    return `${limit}−${Math.abs(dbm)} dBm`
}

export type Quality = { label: string; tone: 'positive' | 'warning' | 'error' | 'neutral' }

export function signalQuality(csq: number): Quality {
    switch (signalBars(csq)) {
        case 4:
            return { label: 'Excellent', tone: 'positive' }
        case 3:
            return { label: 'Good', tone: 'positive' }
        case 2:
            return { label: 'Fair', tone: 'neutral' }
        case 1:
            return { label: 'Poor', tone: 'warning' }
        default:
            return { label: csq === 99 ? 'Unknown' : 'No signal', tone: 'error' }
    }
}

// HDOP (how well the satellites are spread across the sky; lower is better). The usual bands.
export function hdopQuality(hdop: number): Quality {
    if (hdop <= 1) return { label: 'Ideal', tone: 'positive' }
    if (hdop <= 2) return { label: 'Excellent', tone: 'positive' }
    if (hdop <= 5) return { label: 'Good', tone: 'neutral' }
    if (hdop <= 10) return { label: 'Moderate', tone: 'warning' }
    return { label: 'Poor', tone: 'error' }
}

export function formatUptime(seconds: number): string {
    const minutes = Math.floor(seconds / 60)
    if (minutes < 60) return `${minutes}m`
    const hours = Math.floor(minutes / 60)
    if (hours < 48) return `${hours}h ${minutes % 60}m`
    return `${Math.floor(hours / 24)}d ${hours % 24}h`
}
