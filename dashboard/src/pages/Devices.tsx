import { Fragment, useEffect, useState } from 'react'
import { AlertTriangle, Cpu } from 'lucide-react'
import {
    acceptDeviceHardware,
    getDevices,
    getVehicles,
    removeDevice,
    type HardwareIds,
    type TapTraceDevice,
} from '../lib/api'
import { DeviceDialog } from '../components/DeviceDialog'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { Card, Page } from '../components/ui/Page'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { formatDateTime, timeAgo } from '../lib/format'

// How often the page asks again, so a unit that has just been switched on appears by itself.
const REFRESH_MS = 5000

const HARDWARE_LABELS: Record<keyof HardwareIds, string> = {
    hardware_mac: 'ESP32 MAC',
    modem_imei: 'Modem IMEI',
    sim_iccid: 'SIM ICCID',
}
const HARDWARE_FIELDS = Object.keys(HARDWARE_LABELS) as (keyof HardwareIds)[]

const loadUnits = () => Promise.all([getDevices(), getVehicles()])

// The two actions that need a second look before they happen.
type Confirmation = { kind: 'remove' | 'accept'; device: TapTraceDevice }

function HardwareList({ device }: { device: TapTraceDevice }) {
    const reported = HARDWARE_FIELDS.filter((f) => device[f])
    return (
        <div className="text-on-surface-variant text-xs">
            {reported.length === 0 && <span className="block">Not reported yet</span>}
            {reported.map((f) => (
                <span key={f} className="block whitespace-nowrap">
                    {HARDWARE_LABELS[f]}{' '}
                    <span className="text-on-surface font-mono">{device[f]}</span>
                </span>
            ))}
            {device.firmware_version && (
                <span className="block">Firmware {device.firmware_version}</span>
            )}
        </div>
    )
}

function LastSeen({ at }: { at: string | null }) {
    if (!at) return 'never'
    return <span title={formatDateTime(at)}>{timeAgo(at)}</span>
}

export default function Devices() {
    const { data, error, refresh } = useResource(loadUnits, 'Could not load TapTrace units.')
    const [devices, vehicles] = data ?? [null, []]
    const showSnackbar = useSnackbar()
    // The unit in the form: being registered, or (if already registered) edited.
    const [selected, setSelected] = useState<TapTraceDevice | null>(null)
    const [confirming, setConfirming] = useState<Confirmation | null>(null)
    const [busyId, setBusyId] = useState<string | null>(null)

    useEffect(() => {
        const repeat = setInterval(refresh, REFRESH_MS)
        return () => clearInterval(repeat)
    }, [refresh])

    const waiting = (devices ?? []).filter((d) => d.status === 'pending')
    const registered = (devices ?? []).filter((d) => d.status === 'registered')
    const removed = (devices ?? []).filter((d) => d.status === 'removed')

    // Runs a confirmed action, then reloads. The backend's message is shown if it refuses.
    async function runConfirmed({ kind, device }: Confirmation) {
        setConfirming(null)
        setBusyId(device.device_id)
        try {
            if (kind === 'remove') {
                await removeDevice(device.device_id)
                showSnackbar(`${device.device_code} removed.`)
            } else {
                await acceptDeviceHardware(device.device_id)
                showSnackbar('New hardware accepted.')
            }
            await refresh()
        } catch (err) {
            showSnackbar(
                err instanceof Error ? err.message : 'Could not update that unit.',
                'error'
            )
        } finally {
            setBusyId(null)
        }
    }

    function removeButton(device: TapTraceDevice) {
        return (
            <Button
                size="sm"
                variant="dangerText"
                disabled={busyId === device.device_id}
                onClick={() => setConfirming({ kind: 'remove', device })}
            >
                Remove
            </Button>
        )
    }

    return (
        <Page
            title="TapTrace Units"
            description="A unit appears here the first time it reaches MovIO. It can work once you register it."
        >
            {error && <Banner>{error}</Banner>}

            {!devices && !error && (
                <Card>
                    <LoadingRows />
                </Card>
            )}

            {devices?.length === 0 && (
                <Card>
                    <EmptyState icon={Cpu} title="No unit has reached the system yet">
                        Give a new unit its code and flespi token, then switch it on.
                    </EmptyState>
                </Card>
            )}

            {waiting.length > 0 && (
                <section className="space-y-2">
                    <h2 className="text-base font-semibold">
                        Waiting for registration ({waiting.length})
                    </h2>
                    {waiting.map((d) => (
                        <Card
                            key={d.device_id}
                            className="border-primary flex flex-wrap items-center justify-between gap-4 p-4"
                        >
                            <div>
                                <p className="font-mono font-medium">{d.device_code}</p>
                                <p className="text-on-surface-variant mt-0.5 mb-2 text-xs">
                                    First seen <LastSeen at={d.first_seen_at} /> · last seen{' '}
                                    <LastSeen at={d.last_seen} />
                                </p>
                                <HardwareList device={d} />
                            </div>
                            <div className="flex gap-2">
                                {removeButton(d)}
                                <Button
                                    size="sm"
                                    disabled={busyId === d.device_id}
                                    onClick={() => setSelected(d)}
                                >
                                    Register
                                </Button>
                            </div>
                        </Card>
                    ))}
                </section>
            )}

            {registered.length > 0 && (
                <section className="space-y-2">
                    <h2 className="text-base font-semibold">Registered</h2>
                    <Card>
                        <div className="overflow-x-auto">
                            <table className="data-table">
                                <thead>
                                    <tr>
                                        <th>Unit</th>
                                        <th>Vehicle</th>
                                        <th>Hardware</th>
                                        <th>Last seen</th>
                                        <th>
                                            <span className="sr-only">Actions</span>
                                        </th>
                                    </tr>
                                </thead>
                                <tbody>
                                    {registered.map((d) => (
                                        <Fragment key={d.device_id}>
                                            <tr>
                                                <td className="whitespace-nowrap">
                                                    <span className="font-mono">
                                                        {d.device_code}
                                                    </span>
                                                    {d.sim_number && (
                                                        <span className="text-on-surface-variant block font-mono text-xs">
                                                            {d.sim_number}
                                                        </span>
                                                    )}
                                                </td>
                                                <td className="font-mono whitespace-nowrap">
                                                    {d.plate_number ?? '—'}
                                                </td>
                                                <td>
                                                    <HardwareList device={d} />
                                                </td>
                                                <td className="whitespace-nowrap">
                                                    <LastSeen at={d.last_seen} />
                                                </td>
                                                <td className="text-right whitespace-nowrap">
                                                    <Button
                                                        size="sm"
                                                        variant="text"
                                                        onClick={() => setSelected(d)}
                                                    >
                                                        Edit
                                                    </Button>
                                                    {removeButton(d)}
                                                </td>
                                            </tr>

                                            {d.pending_hardware && (
                                                <tr>
                                                    <td colSpan={5}>
                                                        <div className="bg-warning-container text-on-warning-container flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3">
                                                            <div className="flex items-start gap-2.5">
                                                                <AlertTriangle
                                                                    className="mt-0.5 h-4 w-4 shrink-0"
                                                                    aria-hidden="true"
                                                                />
                                                                <div>
                                                                    <p className="font-medium">
                                                                        {d.device_code} reports
                                                                        different hardware
                                                                    </p>
                                                                    {HARDWARE_FIELDS.filter(
                                                                        (f) =>
                                                                            d.pending_hardware?.[f]
                                                                    ).map((f) => (
                                                                        <p
                                                                            key={f}
                                                                            className="text-xs"
                                                                        >
                                                                            {HARDWARE_LABELS[f]}:
                                                                            saved{' '}
                                                                            <span className="font-mono">
                                                                                {d[f]}
                                                                            </span>
                                                                            , now{' '}
                                                                            <span className="font-mono">
                                                                                {
                                                                                    d
                                                                                        .pending_hardware?.[
                                                                                        f
                                                                                    ]
                                                                                }
                                                                            </span>
                                                                        </p>
                                                                    ))}
                                                                </div>
                                                            </div>
                                                            <Button
                                                                size="sm"
                                                                variant="outlined"
                                                                className="bg-surface-lowest"
                                                                disabled={busyId === d.device_id}
                                                                onClick={() =>
                                                                    setConfirming({
                                                                        kind: 'accept',
                                                                        device: d,
                                                                    })
                                                                }
                                                            >
                                                                Accept new hardware
                                                            </Button>
                                                        </div>
                                                    </td>
                                                </tr>
                                            )}
                                        </Fragment>
                                    ))}
                                </tbody>
                            </table>
                        </div>
                    </Card>
                </section>
            )}

            {removed.length > 0 && (
                <section className="space-y-2">
                    <h2 className="text-on-surface-variant text-base font-semibold">Removed</h2>
                    <Card className="divide-outline-variant divide-y">
                        {removed.map((d) => (
                            <div
                                key={d.device_id}
                                className="flex flex-wrap items-center justify-between gap-3 px-4 py-2.5"
                            >
                                <p className="text-on-surface-variant">
                                    <span className="font-mono">{d.device_code}</span>
                                    <span className="ml-3 text-xs">
                                        last seen <LastSeen at={d.last_seen} />
                                    </span>
                                </p>
                                <Button size="sm" variant="text" onClick={() => setSelected(d)}>
                                    Register again
                                </Button>
                            </div>
                        ))}
                    </Card>
                </section>
            )}

            {selected && devices && (
                <DeviceDialog
                    device={selected}
                    devices={devices}
                    vehicles={vehicles}
                    onClose={() => setSelected(null)}
                    onSaved={async (message) => {
                        setSelected(null)
                        showSnackbar(message)
                        await refresh()
                    }}
                />
            )}

            {confirming && (
                <Dialog
                    title={
                        confirming.kind === 'remove'
                            ? `Remove ${confirming.device.device_code}?`
                            : `Accept new hardware for ${confirming.device.device_code}?`
                    }
                    description={
                        confirming.kind === 'remove'
                            ? 'It will no longer be allowed to work. To stop it connecting at all, also delete its token in flespi.'
                            : 'Only do this if you know the part was replaced.'
                    }
                    submitLabel={
                        confirming.kind === 'remove' ? 'Remove unit' : 'Accept new hardware'
                    }
                    destructive={confirming.kind === 'remove'}
                    onClose={() => setConfirming(null)}
                    onSubmit={() => runConfirmed(confirming)}
                />
            )}
        </Page>
    )
}
