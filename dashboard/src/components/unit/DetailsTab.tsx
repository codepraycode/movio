import type { ReactNode } from 'react'
import type { TapTraceDevice } from '../../lib/api'
import { formatDateTime, timeAgo } from '../../lib/format'
import { Button } from '../ui/Button'
import { Card } from '../ui/Page'
import { Fact } from '../fleet/Fact'
import { HARDWARE_FIELDS, HARDWARE_LABELS } from '../fleet/hardware'

const Mono = ({ children }: { children: ReactNode }) => (
    <span className="font-mono text-[13px] break-all">{children}</span>
)

const None = ({ children = '—' }: { children?: ReactNode }) => (
    <span className="text-on-surface-variant">{children}</span>
)

// A date and how long ago, e.g. "3 Dec, 14:05 (2m ago)".
function When({ at, never = 'Never' }: { at: string | null; never?: string }) {
    if (!at) return <None>{never}</None>
    return (
        <>
            {formatDateTime(at)} <span className="text-on-surface-variant">({timeAgo(at)})</span>
        </>
    )
}

function Group({ title, children }: { title: string; children: ReactNode }) {
    return (
        <Card className="p-4 sm:p-5">
            <h2 className="text-base font-semibold">{title}</h2>
            <dl className="mt-3 grid grid-cols-1 gap-x-6 gap-y-3 sm:grid-cols-2">{children}</dl>
        </Card>
    )
}

// Who and what this unit is: identity, the parts inside it, and the raw last report.
export function DetailsTab({
    device,
    busy,
    onRemove,
}: {
    device: TapTraceDevice
    busy: boolean
    onRemove: () => void
}) {
    return (
        <div className="space-y-4">
            <div className="grid gap-4 lg:grid-cols-2">
                <Group title="Identity">
                    <Fact label="Unit code">
                        <Mono>{device.device_code}</Mono>
                    </Fact>
                    <Fact label="SIM number">
                        {device.sim_number ? <Mono>{device.sim_number}</Mono> : <None />}
                    </Fact>
                    <Fact label="First reached MovIO">
                        <When at={device.first_seen_at} />
                    </Fact>
                    <Fact label="Registered">
                        <When at={device.registered_at} />
                    </Fact>
                    <Fact label="Last active">
                        <When at={device.last_seen} never="Never heard from" />
                    </Fact>
                    <Fact label="System ID">
                        <Mono>{device.device_id}</Mono>
                    </Fact>
                </Group>

                <Group title="Hardware">
                    {HARDWARE_FIELDS.map((f) => (
                        <Fact key={f} label={HARDWARE_LABELS[f]}>
                            {device[f] ? <Mono>{device[f]}</Mono> : <None>Not reported</None>}
                        </Fact>
                    ))}
                    <Fact label="Firmware">
                        {device.firmware_version ?? <None>Not reported</None>}
                    </Fact>
                </Group>
            </div>

            {device.health && device.health_at && (
                <Card className="p-4 sm:p-5">
                    <h2 className="text-base font-semibold">Last health report</h2>
                    <p className="text-on-surface-variant mt-0.5 text-xs">
                        Exactly what the unit sent, {formatDateTime(device.health_at)} (
                        {timeAgo(device.health_at)}). MovIO keeps only the latest one.
                    </p>
                    <pre className="bg-surface-container mt-3 overflow-x-auto rounded-xl p-3 font-mono text-xs leading-relaxed">
                        {JSON.stringify(device.health, null, 2)}
                    </pre>
                </Card>
            )}

            {device.status !== 'removed' && (
                <Card className="flex flex-wrap items-center justify-between gap-3 p-4 sm:p-5">
                    <div className="min-w-0 flex-1">
                        <h2 className="text-base font-semibold">Remove this unit</h2>
                        <p className="text-on-surface-variant mt-0.5 text-xs">
                            It stops being allowed to work. Its trip history is kept. To stop it
                            connecting at all, also delete its token in flespi.
                        </p>
                    </div>
                    <Button variant="dangerText" disabled={busy} onClick={onRemove}>
                        Remove unit
                    </Button>
                </Card>
            )}
        </div>
    )
}
