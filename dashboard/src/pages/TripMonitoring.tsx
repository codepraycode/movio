import { useEffect, useState } from 'react'
import { CheckCircle2, Radio, XCircle, type LucideIcon } from 'lucide-react'
import { getTripsMonitor, type TripMonitorStatus } from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Occupancy } from '../components/ui/Occupancy'
import { Card, Page } from '../components/ui/Page'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatusChip, type Tone } from '../components/ui/StatusChip'
import { useNow } from '../hooks/useNow'
import { useResource } from '../hooks/useResource'
import { formatDateTime, formatDuration, formatElapsed } from '../lib/format'
import { getSocket } from '../lib/socket'
import { VEHICLE_TYPE_LABEL } from '../lib/vehicle'

// Matches the TapTrace device's real ~5s location-update cadence.
const POLL_INTERVAL_MS = 5_000
const LIVE_EVENTS = ['trip:started', 'trip:ended', 'trip:passengers'] as const

const STATUS_META: Record<TripMonitorStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
    active: { label: 'Active', tone: 'positive', icon: Radio },
    completed: { label: 'Completed', tone: 'neutral', icon: CheckCircle2 },
    cancelled: { label: 'Cancelled', tone: 'error', icon: XCircle },
}

type Filter = TripMonitorStatus | 'all'

export default function TripMonitoring() {
    const {
        data: trips,
        error,
        refresh,
    } = useResource(getTripsMonitor, 'Could not load trip data.')
    const [filter, setFilter] = useState<Filter>('all')
    const now = useNow(30_000) // keeps running durations moving

    useEffect(() => {
        const interval = setInterval(refresh, POLL_INTERVAL_MS)
        // A tap or a trip starting should show at once, not at the next poll.
        const socket = getSocket()
        LIVE_EVENTS.forEach((event) => socket.on(event, refresh))
        return () => {
            clearInterval(interval)
            LIVE_EVENTS.forEach((event) => socket.off(event, refresh))
        }
    }, [refresh])

    const countOf = (status: TripMonitorStatus) => trips?.filter((t) => t.status === status).length
    const visible = trips?.filter((t) => filter === 'all' || t.status === filter)

    return (
        <Page
            title="Trip Monitoring"
            description="Active and recent trips (latest 50), with live passenger counts."
        >
            <Segmented
                label="Trip status"
                value={filter}
                onChange={setFilter}
                options={[
                    { value: 'all', label: 'All', count: trips?.length },
                    { value: 'active', label: 'Active', count: countOf('active') },
                    { value: 'completed', label: 'Completed', count: countOf('completed') },
                    { value: 'cancelled', label: 'Cancelled', count: countOf('cancelled') },
                ]}
            />

            {error && <Banner>{error}</Banner>}

            <Card>
                {!visible ? (
                    !error && <LoadingRows />
                ) : visible.length === 0 ? (
                    <EmptyState icon={Radio} title="No trips here">
                        Trips appear once a driver starts one.
                    </EmptyState>
                ) : (
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Vehicle</th>
                                    <th>Route</th>
                                    <th>Driver</th>
                                    <th>Status</th>
                                    <th>Passengers</th>
                                    <th>Started</th>
                                    <th>Duration</th>
                                </tr>
                            </thead>
                            <tbody>
                                {visible.map((trip) => {
                                    const meta = STATUS_META[trip.status]
                                    return (
                                        <tr key={trip.trip_id}>
                                            <td className="whitespace-nowrap">
                                                <span className="font-mono">
                                                    {trip.plate_number}
                                                </span>
                                                <span className="text-on-surface-variant block text-xs">
                                                    {VEHICLE_TYPE_LABEL[trip.vehicle_type]}
                                                </span>
                                            </td>
                                            <td>{trip.route_name ?? 'No route assigned'}</td>
                                            <td className="whitespace-nowrap">
                                                {trip.driver_name}
                                            </td>
                                            <td>
                                                <StatusChip tone={meta.tone} icon={meta.icon}>
                                                    {meta.label}
                                                </StatusChip>
                                            </td>
                                            <td className="whitespace-nowrap">
                                                {/* The API counts riders aboard for an active
                                                    trip, total riders carried once it is over. */}
                                                {trip.status === 'active' ? (
                                                    <Occupancy
                                                        count={trip.passenger_count}
                                                        capacity={trip.capacity}
                                                    />
                                                ) : (
                                                    <>
                                                        <span className="font-mono">
                                                            {trip.passenger_count}
                                                        </span>{' '}
                                                        <span className="text-on-surface-variant text-xs">
                                                            carried
                                                        </span>
                                                    </>
                                                )}
                                            </td>
                                            <td className="font-mono text-[13px] whitespace-nowrap">
                                                {formatDateTime(trip.start_time)}
                                            </td>
                                            <td className="font-mono text-[13px] whitespace-nowrap">
                                                {trip.status === 'active'
                                                    ? formatDuration(trip.start_time, now)
                                                    : trip.end_time
                                                      ? formatElapsed(
                                                            trip.start_time,
                                                            trip.end_time
                                                        )
                                                      : '—'}
                                            </td>
                                        </tr>
                                    )
                                })}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>
        </Page>
    )
}
