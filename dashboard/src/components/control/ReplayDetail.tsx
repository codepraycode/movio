import { Link } from 'react-router-dom'
import { History } from 'lucide-react'
import type { ActiveTrip } from '../../lib/api'
import { PanelHeader } from './PanelHeader'
import { useAuth } from '../../hooks/useAuth'
import { formatDateTime, timeAgo } from '../../lib/format'
import { FRESHNESS_LABEL, freshnessOf } from '../../lib/freshness'
import { formatCoords } from '../../lib/geo'

// A replayed recorded trip, selected on the map. It looks like a live vehicle to the
// public; admins are told plainly what it is. There is nothing to manage on it here:
// the super admin starts and stops replays on the Replays page.
export function ReplayDetail({
    trip,
    now,
    onBack,
}: {
    trip: ActiveTrip | undefined // undefined = this round of the replay has finished
    now: number
    onBack: () => void
}) {
    const { user } = useAuth()

    if (!trip) {
        return (
            <>
                <PanelHeader title="Replay" onBack={onBack} />
                <p className="text-on-surface-variant p-5 text-sm">
                    This round of the replay has finished. If the replay is still playing, it has
                    started again as a new trip on the map.
                </p>
            </>
        )
    }

    const at = trip.last_location_at
    return (
        <>
            <PanelHeader
                title={<span className="font-mono">{trip.plate_number}</span>}
                subtitle="Replay of a recorded trip"
                onBack={onBack}
            />
            <div className="space-y-4 p-5 text-sm">
                <div className="bg-surface-low flex gap-3 rounded-xl p-4">
                    <History className="text-primary h-5 w-5 shrink-0" aria-hidden="true" />
                    <p>
                        Recorded trip · {trip.replay_of && formatDateTime(trip.replay_of)}. Played
                        again exactly as it was recorded. It is not counted as a trip, and nobody
                        can board it.
                    </p>
                </div>
                <dl className="grid grid-cols-[auto_1fr] gap-x-4 gap-y-2">
                    <dt className="text-on-surface-variant">Driver then</dt>
                    <dd>{trip.driver_name}</dd>
                    <dt className="text-on-surface-variant">Route</dt>
                    <dd>{trip.route_name ?? 'No route set'}</dd>
                    <dt className="text-on-surface-variant">Position</dt>
                    <dd>
                        {trip.latitude !== null && trip.longitude !== null && at
                            ? `${formatCoords(trip.latitude, trip.longitude)} · ${FRESHNESS_LABEL[freshnessOf(at, now)]} · ${timeAgo(at, now)}`
                            : 'Not reached the first position yet'}
                    </dd>
                </dl>
                {user?.is_super_admin && (
                    <Link to="/replays" className="text-primary inline-block font-medium underline">
                        Manage replays
                    </Link>
                )}
            </div>
        </>
    )
}
