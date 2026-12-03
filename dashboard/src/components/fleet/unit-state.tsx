import { AlertTriangle, Bus, CheckCircle2, CircleSlash, Clock, WifiOff } from 'lucide-react'
import type { FleetUnit, TapTraceDevice } from '../../lib/api'
import { StatusChip } from '../ui/StatusChip'

// Where a unit is in its life: it reached MovIO and waits, an admin registered it, or removed it.
export function RegistrationChip({ status }: { status: TapTraceDevice['status'] }) {
    if (status === 'registered')
        return (
            <StatusChip tone="positive" icon={CheckCircle2}>
                Registered
            </StatusChip>
        )
    if (status === 'pending')
        return (
            <StatusChip tone="warning" icon={Clock}>
                Waiting for setup
            </StatusChip>
        )
    return (
        <StatusChip tone="neutral" icon={CircleSlash}>
            Removed
        </StatusChip>
    )
}

// Whether a registered unit can run trips, and if it is running one now.
// `fleet` is the unit's entry from GET /admin/fleet (only units on a trip or ready have one).
export function TripReadinessChip({
    device,
    fleet,
}: {
    device: TapTraceDevice
    fleet: FleetUnit | undefined
}) {
    if (device.status !== 'registered') return null
    if (fleet?.state === 'on_trip')
        return (
            <StatusChip tone="positive" icon={Bus}>
                On a trip
            </StatusChip>
        )
    if (device.ready) return <StatusChip tone="positive">Ready for trips</StatusChip>
    return (
        <StatusChip tone="warning" icon={AlertTriangle}>
            {device.missing.includes('vehicle') ? 'Needs a vehicle' : 'Needs a driver'}
        </StatusChip>
    )
}

// What a unit's state is, in words. "Online" = heard from in the last 3 minutes.
// A unit that has never sent a health report (firmware 11) is not called offline just
// because it is quiet: it only speaks when something happens.
export function OnlineChip({ online, reportsHealth }: { online: boolean; reportsHealth: boolean }) {
    if (online) return <StatusChip tone="positive">Online</StatusChip>
    if (!reportsHealth) return <StatusChip tone="neutral">No health reports</StatusChip>
    return (
        <StatusChip tone="warning" icon={WifiOff}>
            Offline
        </StatusChip>
    )
}
