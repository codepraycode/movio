import { Fragment, useCallback, useEffect, useState } from 'react'
import { AlertTriangle } from 'lucide-react'
import {
    acceptDeviceHardware,
    getDevices,
    getVehicles,
    registerDevice,
    removeDevice,
    updateDevice,
    type HardwareIds,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { timeAgo } from '../lib/format'

// How often the page asks again, so a unit that has just been switched on appears by itself.
const REFRESH_MS = 5000

const HARDWARE_LABELS: Record<keyof HardwareIds, string> = {
    hardware_mac: 'ESP32 MAC',
    modem_imei: 'Modem IMEI',
    sim_iccid: 'SIM ICCID',
}
const HARDWARE_FIELDS = Object.keys(HARDWARE_LABELS) as (keyof HardwareIds)[]

const inputClass =
    'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:border-brand disabled:opacity-60'
const primaryButtonClass =
    'text-sm font-medium bg-brand text-white rounded-lg px-4 py-2 hover:bg-brand/90 disabled:opacity-50 transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2'
const linkButtonClass =
    'text-sm font-medium transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/40 outline-none rounded px-1.5 py-1'

function HardwareList({ device }: { device: TapTraceDevice }) {
    const reported = HARDWARE_FIELDS.filter((f) => device[f])
    return (
        <>
            {reported.length === 0 && <span className="text-ink/40">Not reported yet</span>}
            {reported.map((f) => (
                <span key={f} className="block">
                    {HARDWARE_LABELS[f]} <span className="font-mono">{device[f]}</span>
                </span>
            ))}
            {device.firmware_version && (
                <span className="block">Firmware {device.firmware_version}</span>
            )}
        </>
    )
}

export default function Devices() {
    const [devices, setDevices] = useState<TapTraceDevice[] | null>(null)
    const [vehicles, setVehicles] = useState<Vehicle[]>([])
    // Two messages, so the automatic refresh doesn't wipe the reason an action failed.
    const [loadError, setLoadError] = useState<string | null>(null)
    const [actionError, setActionError] = useState<string | null>(null)
    // The unit in the form: being registered, or (if already registered) edited.
    const [selected, setSelected] = useState<TapTraceDevice | null>(null)
    const [vehicleId, setVehicleId] = useState('')
    const [simNumber, setSimNumber] = useState('')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)

    const refresh = useCallback(async () => {
        try {
            const [deviceList, vehicleList] = await Promise.all([getDevices(), getVehicles()])
            setDevices(deviceList)
            setVehicles(vehicleList)
            setLoadError(null)
        } catch {
            setLoadError('Could not load TapTrace units.')
        }
    }, [])

    useEffect(() => {
        // setTimeout(…, 0) defers the first load off the effect's synchronous call
        // stack - see the same pattern/reasoning in StatusFooter.tsx.
        const first = setTimeout(refresh, 0)
        const repeat = setInterval(refresh, REFRESH_MS)
        return () => {
            clearTimeout(first)
            clearInterval(repeat)
        }
    }, [refresh])

    const waiting = (devices ?? []).filter((d) => d.status === 'pending')
    const registered = (devices ?? []).filter((d) => d.status === 'registered')
    const removed = (devices ?? []).filter((d) => d.status === 'removed')
    const editing = selected?.status === 'registered'

    function openForm(device: TapTraceDevice) {
        setSelected(device)
        setVehicleId(device.vehicle_id ?? '')
        setSimNumber(device.sim_number ?? '')
        setFormError(null)
        setActionError(null)
    }

    async function handleSubmit() {
        if (!selected) return

        setSaving(true)
        setFormError(null)
        try {
            const details = { vehicle_id: vehicleId || null, sim_number: simNumber.trim() || null }
            const save = editing ? updateDevice : registerDevice
            await save(selected.device_id, details)
            await refresh()
            setSelected(null)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the unit.')
        } finally {
            setSaving(false)
        }
    }

    // Runs one row action, then reloads. The backend's message is shown if it refuses.
    async function runRowAction(deviceId: string, action: () => Promise<unknown>) {
        setBusyId(deviceId)
        setActionError(null)
        try {
            await action()
            await refresh()
        } catch (err) {
            setActionError(err instanceof Error ? err.message : 'Could not update that unit.')
        } finally {
            setBusyId(null)
        }
    }

    function handleRemove(device: TapTraceDevice) {
        const confirmed = window.confirm(
            `Remove ${device.device_code}? It will no longer be allowed to work. ` +
                'To stop it connecting at all, also delete its token in flespi.'
        )
        if (confirmed) {
            if (selected?.device_id === device.device_id) setSelected(null)
            runRowAction(device.device_id, () => removeDevice(device.device_id))
        }
    }

    function handleAccept(device: TapTraceDevice) {
        const confirmed = window.confirm(
            `Accept the new hardware for ${device.device_code}? Only do this if you know the part was replaced.`
        )
        if (confirmed) {
            runRowAction(device.device_id, () => acceptDeviceHardware(device.device_id))
        }
    }

    // Which registered unit already sits on a vehicle (not counting the one in the form).
    function unitOn(vehicle: Vehicle): TapTraceDevice | undefined {
        return registered.find(
            (d) => d.vehicle_id === vehicle.vehicle_id && d.device_id !== selected?.device_id
        )
    }

    return (
        <div className="max-w-5xl">
            <h1 className="text-xl font-semibold text-ink">TapTrace units</h1>
            <p className="text-sm text-ink/50 mt-1">
                A unit appears here the first time it reaches MovIO. It can work once you register
                it.
            </p>

            {[loadError, actionError].map(
                (message) =>
                    message && (
                        <div
                            key={message}
                            className="text-sm text-alert bg-alert/10 border border-alert/20 rounded-lg px-3 py-2 mt-4"
                        >
                            {message}
                        </div>
                    )
            )}

            {selected && (
                <div className="bg-surface border border-line rounded-xl p-5 mt-5">
                    <h2 className="text-sm font-semibold text-ink mb-3">
                        {editing ? 'Edit' : 'Register'}{' '}
                        <span className="font-mono">{selected.device_code}</span>
                    </h2>

                    <div className="flex gap-3">
                        <div className="flex-1">
                            <label
                                htmlFor="device-vehicle"
                                className="block text-xs font-medium text-ink/60 mb-1"
                            >
                                Vehicle
                            </label>
                            <select
                                id="device-vehicle"
                                value={vehicleId}
                                onChange={(e) => setVehicleId(e.target.value)}
                                className={inputClass}
                            >
                                <option value="">Not fitted yet</option>
                                {vehicles
                                    .filter((v) => v.is_active || v.vehicle_id === vehicleId)
                                    .map((v) => {
                                        const other = unitOn(v)
                                        return (
                                            <option
                                                key={v.vehicle_id}
                                                value={v.vehicle_id}
                                                disabled={!!other}
                                            >
                                                {v.plate_number}
                                                {other ? ` (has ${other.device_code})` : ''}
                                            </option>
                                        )
                                    })}
                            </select>
                        </div>
                        <div className="flex-1">
                            <label
                                htmlFor="sim-number"
                                className="block text-xs font-medium text-ink/60 mb-1"
                            >
                                SIM phone number
                            </label>
                            <input
                                id="sim-number"
                                type="tel"
                                maxLength={20}
                                value={simNumber}
                                onChange={(e) => setSimNumber(e.target.value)}
                                placeholder="Optional"
                                className={`${inputClass} font-mono`}
                            />
                        </div>
                    </div>

                    {formError && (
                        <div className="text-sm text-alert bg-alert/10 border border-alert/20 rounded-lg px-3 py-2 mt-4">
                            {formError}
                        </div>
                    )}

                    <div className="flex gap-2 mt-5 pt-4 border-t border-line">
                        <button
                            onClick={handleSubmit}
                            disabled={saving}
                            className={primaryButtonClass}
                        >
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Register unit'}
                        </button>
                        <button
                            onClick={() => setSelected(null)}
                            disabled={saving}
                            className="text-sm font-medium text-ink/70 hover:text-ink transition-colors px-4 py-2 focus-visible:ring-2 focus-visible:ring-brand/40 outline-none rounded-lg"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            {devices && devices.length === 0 && (
                <div className="bg-surface border border-line rounded-xl px-4 py-8 mt-5 text-center">
                    <p className="text-sm text-ink/70">No unit has reached the system yet.</p>
                    <p className="text-sm text-ink/50 mt-1">
                        Give a new unit its code and flespi token, then switch it on.
                    </p>
                </div>
            )}

            {waiting.length > 0 && (
                <section className="mt-5">
                    <h2 className="text-sm font-semibold text-ink mb-2">
                        Waiting for registration ({waiting.length})
                    </h2>
                    <div className="space-y-2">
                        {waiting.map((d) => (
                            <div
                                key={d.device_id}
                                className="bg-surface border border-brand/40 rounded-xl p-4 flex items-start justify-between gap-4"
                            >
                                <div>
                                    <p className="font-mono text-sm text-ink">{d.device_code}</p>
                                    <p className="text-xs text-ink/50 mt-0.5">
                                        First seen {timeAgo(d.first_seen_at)} · last seen{' '}
                                        {d.last_seen ? timeAgo(d.last_seen) : 'never'}
                                    </p>
                                    <div className="text-xs text-ink/60 mt-2">
                                        <HardwareList device={d} />
                                    </div>
                                </div>
                                <div className="shrink-0 flex items-center gap-3">
                                    <button
                                        onClick={() => handleRemove(d)}
                                        disabled={busyId === d.device_id}
                                        className={`${linkButtonClass} text-ink/60 hover:text-alert`}
                                    >
                                        Remove
                                    </button>
                                    <button
                                        onClick={() => openForm(d)}
                                        disabled={busyId === d.device_id}
                                        className={primaryButtonClass}
                                    >
                                        Register
                                    </button>
                                </div>
                            </div>
                        ))}
                    </div>
                </section>
            )}

            {registered.length > 0 && (
                <section className="mt-6">
                    <h2 className="text-sm font-semibold text-ink mb-2">Registered</h2>
                    <div className="bg-surface border border-line rounded-xl overflow-x-auto">
                        <table className="w-full text-sm">
                            <thead>
                                <tr className="text-left text-xs text-ink/40 border-b border-line">
                                    <th className="font-medium px-4 py-2.5">Unit</th>
                                    <th className="font-medium px-4 py-2.5">Vehicle</th>
                                    <th className="font-medium px-4 py-2.5">Hardware</th>
                                    <th className="font-medium px-4 py-2.5">Last seen</th>
                                    <th className="font-medium px-4 py-2.5"></th>
                                </tr>
                            </thead>
                            <tbody>
                                {registered.map((d) => (
                                    <Fragment key={d.device_id}>
                                        <tr className="border-b border-line last:border-0 align-top">
                                            <td className="px-4 py-3">
                                                <span className="font-mono">{d.device_code}</span>
                                                {d.sim_number && (
                                                    <span className="block text-xs font-mono text-ink/40">
                                                        {d.sim_number}
                                                    </span>
                                                )}
                                            </td>
                                            <td className="px-4 py-3 text-ink/60">
                                                {d.plate_number ?? '—'}
                                            </td>
                                            <td className="px-4 py-3 text-xs text-ink/60">
                                                <HardwareList device={d} />
                                            </td>
                                            <td className="px-4 py-3 text-ink/60">
                                                {d.last_seen ? timeAgo(d.last_seen) : 'Never'}
                                            </td>
                                            <td className="px-4 py-3 text-right whitespace-nowrap">
                                                <button
                                                    onClick={() => openForm(d)}
                                                    className={`${linkButtonClass} text-brand hover:text-brand/80`}
                                                >
                                                    Edit
                                                </button>
                                                <button
                                                    onClick={() => handleRemove(d)}
                                                    disabled={busyId === d.device_id}
                                                    className={`${linkButtonClass} text-ink/60 hover:text-alert ml-3`}
                                                >
                                                    Remove
                                                </button>
                                            </td>
                                        </tr>

                                        {d.pending_hardware && (
                                            <tr className="border-b border-line last:border-0 bg-alert/10">
                                                <td colSpan={5} className="px-4 py-3">
                                                    <div className="flex items-center justify-between gap-4">
                                                        <div className="flex items-start gap-2 text-alert">
                                                            <AlertTriangle
                                                                className="h-4 w-4 mt-0.5 shrink-0"
                                                                aria-hidden="true"
                                                            />
                                                            <div>
                                                                <p className="font-medium">
                                                                    {d.device_code} reports
                                                                    different hardware
                                                                </p>
                                                                {HARDWARE_FIELDS.filter(
                                                                    (f) => d.pending_hardware?.[f]
                                                                ).map((f) => (
                                                                    <p key={f} className="text-xs">
                                                                        {HARDWARE_LABELS[f]}: saved{' '}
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
                                                        <button
                                                            onClick={() => handleAccept(d)}
                                                            disabled={busyId === d.device_id}
                                                            className="shrink-0 text-sm font-medium border border-alert/40 text-alert rounded-lg px-3 py-1.5 hover:bg-alert/10 disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-alert/40 outline-none"
                                                        >
                                                            Accept new hardware
                                                        </button>
                                                    </div>
                                                </td>
                                            </tr>
                                        )}
                                    </Fragment>
                                ))}
                            </tbody>
                        </table>
                    </div>
                </section>
            )}

            {removed.length > 0 && (
                <section className="mt-6">
                    <h2 className="text-sm font-semibold text-ink/60 mb-2">Removed</h2>
                    <div className="bg-surface border border-line rounded-xl divide-y divide-line">
                        {removed.map((d) => (
                            <div
                                key={d.device_id}
                                className="px-4 py-3 flex items-center justify-between gap-4"
                            >
                                <p className="text-sm text-ink/60">
                                    <span className="font-mono">{d.device_code}</span>
                                    <span className="text-xs text-ink/40 ml-3">
                                        {d.last_seen
                                            ? `last seen ${timeAgo(d.last_seen)}`
                                            : 'never seen'}
                                    </span>
                                </p>
                                <button
                                    onClick={() => openForm(d)}
                                    className={`${linkButtonClass} text-brand hover:text-brand/80`}
                                >
                                    Register again
                                </button>
                            </div>
                        ))}
                    </div>
                </section>
            )}
        </div>
    )
}
