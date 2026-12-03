import { AlertTriangle, Bus, CheckCircle2, CircleSlash, Clock } from 'lucide-react'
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
