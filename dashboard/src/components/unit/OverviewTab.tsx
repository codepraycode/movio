import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { Bus, ExternalLink, Nfc, Power, Satellite, Send, Timer } from 'lucide-react'
import type { FleetUnit, TapTraceDevice, UnitHealth, Vehicle } from '../../lib/api'
import type { HealthSample } from '../../hooks/useHealthHistory'
import { timeAgo } from '../../lib/format'
import { formatDistance } from '../../lib/geo'
import { offCampusBy } from './unit-position'
import { VEHICLE_TYPE_LABEL } from '../../lib/vehicle'
import { Card } from '../ui/Page'
import { StatusChip } from '../ui/StatusChip'
import { Fact } from '../fleet/Fact'
import { formatDbm, formatUptime, hdopQuality, signalQuality } from '../fleet/health-format'
import { Heartbeat } from './Heartbeat'
import { SignalBars } from './SignalBars'
import { Sparkline } from './Sparkline'
import { Tile } from './Tile'
import { queueGrowing } from './unit-issues'

const None = ({ children = 'None' }: { children?: ReactNode }) => (
    <span className="text-on-surface-variant">{children}</span>
)

// The unit's live figures. Everything here comes from its latest health report, which
// the page refreshes the moment a new one arrives (see Unit.tsx and useHealthHistory).
export function OverviewTab({
    device,
    vehicle,
    fleet,
    samples,
    now,
    onEditVehicle,
}: {
    device: TapTraceDevice
    vehicle: Vehicle | undefined
    fleet: FleetUnit | undefined
    samples: HealthSample[]
    now: number
    onEditVehicle: (vehicle: Vehicle) => void
}) {
    const h = device.health
    return (
        <div className="space-y-4">
            {h && device.health_at ? (
                <Live
                    device={device}
                    health={h}
                    healthAt={device.health_at}
                    fleet={fleet}
                    samples={samples}
                    now={now}
                />
            ) : (
                <Card className="p-5">
                    <h2 className="text-base font-semibold">No health reports yet</h2>
                    <p className="text-on-surface-variant mt-1 text-sm leading-relaxed">
                        This unit has never sent one. Firmware 11 only speaks when something happens
                        (a tap, a trip, a position), so MovIO cannot say whether it is online
                        between those. Firmware 12 sends signal, GPS, card-reader and queue figures
                        every minute; they will appear here live.
                    </p>
                    {device.last_seen && (
                        <p className="mt-3 text-sm">
                            Last heard from{' '}
                            <span className="font-medium">{timeAgo(device.last_seen, now)}</span>.
                        </p>
                    )}
                </Card>
            )}

            <VehicleAndTrip
                device={device}
                vehicle={vehicle}
                fleet={fleet}
                onEditVehicle={onEditVehicle}
            />
        </div>
    )
}

function Live({
    device,
    health: h,
    healthAt,
    fleet,
    samples,
    now,
}: {
    device: TapTraceDevice
    health: UnitHealth
    healthAt: string
    fleet: FleetUnit | undefined
    samples: HealthSample[]
    now: number
}) {
    const stale = !device.online // an offline unit's figures are its last report
    const quality = h.csq === undefined ? null : signalQuality(h.csq)

    const growing = queueGrowing(samples)

    // Uptime counts on between reports while the unit is online; the next report corrects it.
    const upNow =
        h.up === undefined
            ? undefined
            : h.up + (stale ? 0 : Math.max(0, Math.floor((now - Date.parse(healthAt)) / 1000)))

    return (
        <>
            {stale && (
                <p className="text-on-surface-variant text-xs">
                    The figures below are the unit&apos;s last report, {timeAgo(healthAt, now)}.
                </p>
            )}

            <Card className={stale ? 'opacity-70' : undefined}>
                <div className="grid gap-5 p-4 sm:p-5 md:grid-cols-[1.2fr_1fr] md:gap-8">
                    <div>
                        <p className="text-on-surface-variant text-[13px]">Cellular signal</p>
                        <div className="mt-3 flex items-end gap-5">
                            <SignalBars csq={h.csq} size="lg" />
                            <div className="min-w-0">
                                <p className="text-2xl leading-none font-semibold">
                                    {h.csq === undefined ? '—' : formatDbm(h.csq)}
                                </p>
                                <div className="mt-2 flex flex-wrap items-center gap-x-2 gap-y-1">
                                    {quality && (
                                        <StatusChip tone={quality.tone}>{quality.label}</StatusChip>
                                    )}
                                    {h.csq !== undefined && (
                                        <span
                                            className="text-on-surface-variant text-xs"
                                            title="The modem reports a number from 0 to 31 (CSQ); the strength in dBm is worked out from it: -113 + 2 × CSQ."
                                        >
                                            CSQ {h.csq === 99 ? '99 (unknown)' : h.csq}
                                        </span>
                                    )}
                                </div>
                            </div>
                        </div>
                        <div className="text-on-surface-variant mt-4">
                            <Sparkline
                                values={samples.map((s) => s.dbm)}
                                label="Signal strength in dBm, since you opened this page"
                            />
                            <p className="mt-1 text-[11px]">
                                {samples.length >= 2
                                    ? 'dBm since you opened this page. Closer to 0 is stronger.'
                                    : 'A trend line appears after the second report.'}
                            </p>
                        </div>
                    </div>

                    <div className="space-y-4">
                        <div className="flex flex-wrap items-center gap-2">
                            {h.mode && h.mode !== 'normal' && (
                                <StatusChip tone="warning">
                                    {h.mode.toUpperCase()} check mode
                                </StatusChip>
                            )}
                        </div>
                        <Heartbeat healthAt={healthAt} now={now} />
                    </div>
                </div>
            </Card>

            <div className="grid grid-cols-2 gap-3 lg:grid-cols-3">
                <Tile
                    icon={Satellite}
                    label="GPS"
                    stale={stale}
                    value={h.fix === undefined ? '—' : h.fix ? 'Fix' : 'No fix'}
                    tone={
                        h.fix === 1
                            ? 'positive'
                            : h.fix === 0 && h.trip === 1
                              ? 'warning'
                              : 'neutral'
                    }
                    note={
                        <>
                            {h.sats !== undefined &&
                                `${h.sats} satellite${h.sats === 1 ? '' : 's'}`}
                            {h.hdop !== undefined && h.fix === 1 && (
                                <>
                                    {h.sats !== undefined && ' · '}HDOP {h.hdop} (
                                    {hdopQuality(h.hdop).label})
                                </>
                            )}
                        </>
                    }
                >
                    <Sparkline
                        values={samples.map((s) => s.sats)}
                        label="Satellites since you opened this page"
                    />
                </Tile>

                <Tile
                    icon={Nfc}
                    label="Card reader"
                    stale={stale}
                    value={
                        h.nfc === undefined ? '—' : h.nfc === 0 ? 'Stuck' : `${fmt(h.nfc / 10)}/s`
                    }
                    tone={h.nfc === 0 ? 'error' : 'neutral'}
                    note={
                        h.nfc === undefined
                            ? undefined
                            : `${h.nfc} card check${h.nfc === 1 ? '' : 's'} in the last 10 s`
                    }
                >
                    <Sparkline
                        values={samples.map((s) => s.nfc)}
                        label="Card checks per 10 seconds since you opened this page"
                    />
                </Tile>

                <Tile
                    icon={Send}
                    label="Waiting to send"
                    stale={stale}
                    value={h.q === undefined ? '—' : h.q === 0 ? 'Empty' : h.q}
                    tone={growing ? 'warning' : 'neutral'}
                    note={
                        h.q === undefined
                            ? undefined
                            : growing
                              ? 'Growing: sending is not keeping up'
                              : h.q === 0
                                ? 'Everything has been sent'
                                : `record${h.q === 1 ? '' : 's'} waiting for the network`
                    }
                >
                    <Sparkline
                        values={samples.map((s) => s.queue)}
                        label="Records waiting since you opened this page"
                    />
                </Tile>

                <Tile
                    icon={Bus}
                    label="Trip"
                    stale={stale}
                    value={h.trip === undefined ? '—' : h.trip ? 'Running' : 'None'}
                    tone={h.trip ? 'positive' : 'neutral'}
                    note={
                        fleet?.state === 'on_trip' && fleet.trip_id ? (
                            <Link
                                to={`/?view=trips&trip=${fleet.trip_id}`}
                                className="text-primary underline"
                            >
                                Open in Control Room
                            </Link>
                        ) : h.trip ? (
                            'Started on the unit'
                        ) : (
                            'Boardings need a running trip'
                        )
                    }
                />

                <Tile
                    icon={Power}
                    label="Last restart"
                    stale={stale}
                    value={h.rst ?? '—'}
                    tone={h.bo ? 'warning' : 'neutral'}
                    note={
                        h.bo === undefined
                            ? undefined
                            : h.bo === 0
                              ? 'No brownouts counted'
                              : `${h.bo} brownout${h.bo === 1 ? '' : 's'} counted`
                    }
                />

                <Tile
                    icon={Timer}
                    label="Up for"
                    stale={stale}
                    value={upNow === undefined ? '—' : formatUptime(upNow)}
                    note="since it last started"
                />
            </div>
        </>
    )
}

const fmt = (n: number) => (Number.isInteger(n) ? String(n) : n.toFixed(1))

function VehicleAndTrip({
    device,
    vehicle,
    fleet,
    onEditVehicle,
}: {
    device: TapTraceDevice
    vehicle: Vehicle | undefined
    fleet: FleetUnit | undefined
    onEditVehicle: (vehicle: Vehicle) => void
}) {
    const pos = fleet?.last_position
    const offCampus = offCampusBy(fleet)
    return (
        <Card className="p-4 sm:p-5">
            <h2 className="text-base font-semibold">Vehicle and trip</h2>
            <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3 lg:grid-cols-4">
                <Fact label="Vehicle">
                    {vehicle ? (
                        <button
                            type="button"
                            title="Edit this vehicle"
                            onClick={() => onEditVehicle(vehicle)}
                            className="hover:text-primary -mx-1 rounded px-1 py-0.5 text-left hover:underline"
                        >
                            <span className="font-mono">{vehicle.plate_number}</span>
                            <span className="text-on-surface-variant block text-xs">
                                {VEHICLE_TYPE_LABEL[vehicle.vehicle_type]} · {vehicle.capacity}{' '}
                                seats
                                {!vehicle.is_active && ' · deactivated'}
                            </span>
                        </button>
                    ) : (
                        <None>Not fitted</None>
                    )}
                </Fact>
                <Fact label="Driver">{vehicle?.driver_name ?? <None />}</Fact>
                <Fact label="Usual route">{vehicle?.default_route_name ?? <None />}</Fact>
                <Fact label="Last position">
                    {pos ? (
                        <>
                            <a
                                href={`https://www.openstreetmap.org/?mlat=${pos.latitude}&mlon=${pos.longitude}#map=17/${pos.latitude}/${pos.longitude}`}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="text-primary inline-flex items-center gap-1 font-mono text-[13px] underline"
                            >
                                {pos.latitude.toFixed(5)}, {pos.longitude.toFixed(5)}
                                <ExternalLink className="h-3 w-3" aria-hidden="true" />
                            </a>
                            <span className="text-on-surface-variant block text-xs">
                                {timeAgo(pos.recorded_at)}
                            </span>
                            {offCampus !== null ? (
                                <span className="text-warning block text-xs font-medium">
                                    Off campus · {formatDistance(offCampus)} from the campus
                                    premises
                                </span>
                            ) : (
                                <span className="text-on-surface-variant block text-xs">
                                    On campus
                                </span>
                            )}
                        </>
                    ) : (
                        <None>{device.ready ? 'Not on a trip' : 'None'}</None>
                    )}
                </Fact>
            </dl>
        </Card>
    )
}
