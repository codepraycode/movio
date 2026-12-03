import type { FleetUnit, TapTraceDevice } from '../../lib/api'
import type { HealthSample } from '../../hooks/useHealthHistory'
import { formatDateTime, formatDuration } from '../../lib/format'
import type { CheckSuggestion } from '../fleet/checks'
import { signalBars } from '../fleet/health-format'
import { REPORT_LATE_AFTER_S } from './Heartbeat'

export interface Issue {
    id: string
    tone: 'error' | 'warning' | 'info'
    title: string
    detail?: string
    // Checks that would help, best first. The screen offers the ones that can run now.
    suggest?: CheckSuggestion[]
}

// The queue is "growing" when it rose over the last three reports: sending is not keeping up.
export function queueGrowing(samples: HealthSample[]): boolean {
    const q = samples.slice(-3).map((s) => s.queue)
    return q.length === 3 && q.every((v) => v !== null) && q[0]! < q[1]! && q[1]! < q[2]!
}

// A trip that is running but has sent no location for this long is worth a look.
const LOCATION_STALE_S = 120

// What an admin should look at on this unit, worked out from what the backend knows.
// Figures from a health report are used only while the unit is online: an offline
// unit's last report is old news, so it gets one "offline" item instead.
export function unitIssues(
    device: TapTraceDevice,
    fleet: FleetUnit | undefined,
    now: number,
    samples: HealthSample[]
): Issue[] {
    const issues: Issue[] = []

    if (device.status === 'pending') {
        issues.push({
            id: 'pending',
            tone: 'info',
            title: 'Waiting for setup',
            detail: 'It reached MovIO but is not allowed to work yet. Set it up to register it, or remove it if you do not know it.',
        })
    }
    if (device.status === 'removed') {
        issues.push({
            id: 'removed',
            tone: 'info',
            title: 'Removed',
            detail: 'Its records are ignored; its trip history is kept. To stop it connecting at all, delete its token in flespi.',
        })
    }
    if (device.status !== 'registered') return issues

    // A changed board, modem or SIM has its own box with an Accept button (HardwareWarning).
    if (device.missing.includes('vehicle')) {
        issues.push({
            id: 'vehicle',
            tone: 'warning',
            title: 'Needs a vehicle',
            detail: 'It cannot start trips until it is fitted to a vehicle (Manage).',
        })
    } else if (device.missing.includes('driver')) {
        issues.push({
            id: 'driver',
            tone: 'warning',
            title: 'Needs a driver',
            detail: 'Its vehicle has no driver, so trips cannot start (edit the vehicle).',
        })
    }

    const reportsHealth = !!device.health_at
    if (!device.online && reportsHealth) {
        issues.push({
            id: 'offline',
            tone: 'error',
            title: 'Offline',
            detail: `Not heard from since ${device.last_seen ? formatDateTime(device.last_seen) : 'an unknown time'}. Commands cannot reach it. If it has power and stays offline, it needs a workshop check (modem, SIM, data plan, antenna, power).`,
        })
        return issues
    }

    const h = device.health
    if (!h || !device.online) return issues

    if (h.nfc === 0) {
        issues.push({
            id: 'nfc',
            tone: 'error',
            title: 'Card reader stuck',
            detail: 'The reader made no card checks in the last 10 s, so cards will not be read.',
            suggest: [{ command: 'retune' }, { command: 'status' }],
        })
    }
    if (h.csq !== undefined && signalBars(h.csq) === 0) {
        issues.push({
            id: 'signal',
            tone: 'error',
            title: h.csq === 99 ? 'Signal unknown' : 'No signal',
            detail: 'The modem cannot tell how strong the network is. Records will queue on the unit until it reconnects.',
            suggest: [{ command: 'status' }],
        })
    }

    if (h.fix === 0) {
        // GPS checks are not allowed during a trip, so a running trip gets the check that is.
        issues.push(
            h.trip === 1
                ? {
                      id: 'gps',
                      tone: 'warning',
                      title: 'Trip running without a GPS fix',
                      detail: 'The vehicle is not being tracked. Check that the GPS antenna has a clear view of the sky.',
                      suggest: [{ command: 'status' }, { command: 'gps', minutes: 5 }],
                  }
                : {
                      id: 'gps',
                      tone: 'warning',
                      title: 'No GPS fix',
                      detail: 'The unit has no position, so a trip started now would not be tracked. A GPS check puts the unit in GPS mode for a few minutes and shows what it sees.',
                      suggest: [{ command: 'gps', minutes: 5 }, { command: 'status' }],
                  }
        )
    } else if (fleet?.state === 'on_trip' && fleet.last_position) {
        // The unit says it has a fix, yet no location has reached MovIO for a while.
        const age = (now - Date.parse(fleet.last_position.recorded_at)) / 1000
        if (age > LOCATION_STALE_S) {
            issues.push({
                id: 'location',
                tone: 'warning',
                title: `No location received for ${formatDuration(fleet.last_position.recorded_at, now)}`,
                detail: 'The unit reports a GPS fix, but its positions are not arriving. They may be waiting in its queue because the network is slow or down.',
                suggest: [{ command: 'status' }, { command: 'gps', minutes: 5 }],
            })
        }
    }

    if (queueGrowing(samples)) {
        issues.push({
            id: 'queue',
            tone: 'warning',
            title: 'Records are piling up',
            detail: 'The number of records waiting to be sent rose over the last three reports: sending is not keeping up with the network.',
            suggest: [{ command: 'status' }],
        })
    }
    if (h.bo) {
        issues.push({
            id: 'brownout',
            tone: 'warning',
            title: `${h.bo} brownout${h.bo === 1 ? '' : 's'}`,
            detail: 'The unit restarted because its power dipped. Check the power supply and cable.',
        })
    }
    if (h.mode && h.mode !== 'normal') {
        issues.push({
            id: 'mode',
            tone: 'info',
            title: `In ${h.mode.toUpperCase()} check mode`,
            detail: 'A remote check is running. Normal tapping resumes when it ends.',
            suggest: [{ command: 'stop' }],
        })
    }
    if (device.health_at && (now - Date.parse(device.health_at)) / 1000 > REPORT_LATE_AFTER_S) {
        issues.push({
            id: 'late',
            tone: 'info',
            title: 'A health report is late',
            detail: 'The unit usually reports every minute. If it stays quiet it will be shown as offline after 3 minutes.',
            suggest: [{ command: 'status' }],
        })
    }
    if (fleet?.state === 'on_trip' && h.trip === 0) {
        issues.push({
            id: 'trip-mismatch',
            tone: 'info',
            title: 'A trip is open but the unit says none is running',
            detail: 'The trip may have been started or ended from the app or dashboard. The driver may need to press the trip button.',
        })
    }
    return issues
}
