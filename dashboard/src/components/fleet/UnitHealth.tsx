import { WifiOff } from 'lucide-react'
import type { UnitHealth as Health } from '../../lib/api'
import { StatusChip } from '../ui/StatusChip'
import { LastSeen } from './LastSeen'
import { formatUptime, signalBars } from './health-format'
import { formatDateTime, timeAgo } from '../../lib/format'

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

function SignalBars({ csq }: { csq: number }) {
    const bars = signalBars(csq)
    return (
        <span className="inline-flex items-end gap-0.5" aria-hidden="true">
            {[1, 2, 3, 4].map((n) => (
                <span
                    key={n}
                    className={n <= bars ? 'bg-primary' : 'bg-outline-variant'}
                    style={{ width: 3, height: 4 + n * 3 }}
                />
            ))}
        </span>
    )
}

function Fact({ label, children }: { label: string; children: React.ReactNode }) {
    return (
        <div>
            <dt className="text-on-surface-variant text-xs">{label}</dt>
            <dd className="mt-0.5 text-sm">{children}</dd>
        </div>
    )
}

// The details row under a registered unit on the Fleet page.
export function HealthDetails({
    health,
    healthAt,
    online,
    lastSeen,
}: {
    health: Health | null
    healthAt: string | null
    online: boolean
    lastSeen: string | null
}) {
    if (!health || !healthAt) {
        return (
            <p className="text-on-surface-variant text-xs">
                No health report yet. Firmware 11 doesn&apos;t send one; firmware 12 does, every
                minute.
            </p>
        )
    }
    return (
        <div className="space-y-2">
            {!online && (
                <p className="bg-warning-container text-on-warning-container rounded-xl px-4 py-3 text-xs">
                    <span className="font-medium">
                        Offline since {lastSeen ? formatDateTime(lastSeen) : 'an unknown time'}.
                    </span>{' '}
                    Commands can&apos;t reach it. If it has power and stays offline, it needs a
                    workshop check (modem, SIM, data plan, antenna, power). The figures below are
                    its last report.
                </p>
            )}
            <dl className="grid grid-cols-2 gap-x-6 gap-y-2 sm:grid-cols-4">
                <Fact label="Signal">
                    {health.csq === undefined ? (
                        '—'
                    ) : (
                        <span className="inline-flex items-center gap-2">
                            <SignalBars csq={health.csq} />
                            {health.csq === 99 ? 'unknown' : `CSQ ${health.csq}`}
                        </span>
                    )}
                </Fact>
                <Fact label="GPS">
                    {health.fix === undefined ? (
                        '—'
                    ) : health.fix ? (
                        <>
                            Fix
                            {health.sats !== undefined && ` · ${health.sats} sats`}
                            {health.hdop !== undefined && ` · HDOP ${health.hdop}`}
                        </>
                    ) : (
                        <>
                            No fix
                            {health.sats !== undefined && ` · ${health.sats} sats`}
                        </>
                    )}
                </Fact>
                <Fact label="Card reader">
                    {health.nfc === undefined ? (
                        '—'
                    ) : health.nfc === 0 ? (
                        <span className="text-error font-medium">Stuck (0 checks)</span>
                    ) : (
                        `${health.nfc} checks / 10 s`
                    )}
                </Fact>
                <Fact label="Waiting to send">{health.q ?? '—'}</Fact>
                <Fact label="Trip">
                    {health.trip === undefined ? '—' : health.trip ? 'Running' : 'None'}
                </Fact>
                <Fact label="Last restart">
                    {health.rst ?? '—'}
                    {health.bo ? ` · ${health.bo} brownout${health.bo === 1 ? '' : 's'}` : ''}
                </Fact>
                <Fact label="Up for">
                    {health.up === undefined ? '—' : formatUptime(health.up)}
                </Fact>
                <Fact label="Report">
                    <span title={formatDateTime(healthAt)}>{timeAgo(healthAt)}</span>
                    {health.mode && health.mode !== 'normal' && ` · ${health.mode} mode`}
                </Fact>
            </dl>
            <p className="sr-only">
                Last heard <LastSeen at={lastSeen} />
            </p>
        </div>
    )
}
