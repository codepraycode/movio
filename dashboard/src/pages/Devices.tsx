import { Fragment, useCallback, useEffect, useState } from 'react'
import { AlertTriangle, Plus } from 'lucide-react'
import {
    acceptDeviceHardware,
    getDevices,
    getVehicles,
    registerDevice,
    updateDevice,
    type HardwareIds,
    type TapTraceDevice,
    type Vehicle,
} from '../lib/api'
import { timeAgo } from '../lib/format'

// Same rule as the backend: the code becomes part of the unit's MQTT topics.
const CODE_PATTERN = /^[a-z0-9-]{3,32}$/

const HARDWARE_LABELS: Record<keyof HardwareIds, string> = {
    hardware_mac: 'ESP32 MAC',
    modem_imei: 'Modem IMEI',
    sim_iccid: 'SIM ICCID',
}
const HARDWARE_FIELDS = Object.keys(HARDWARE_LABELS) as (keyof HardwareIds)[]

// "taptrace-03" after "taptrace-02": the next number that has never been used.
function suggestCode(devices: TapTraceDevice[]): string {
    const numbers = devices.map((d) => Number(/^taptrace-(\d+)$/.exec(d.device_code)?.[1] ?? 0))
    return `taptrace-${String(Math.max(0, ...numbers) + 1).padStart(2, '0')}`
}

const inputClass =
    'w-full rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:border-brand disabled:opacity-60'
const linkButtonClass =
    'text-sm font-medium transition-colors disabled:opacity-50 focus-visible:ring-2 focus-visible:ring-brand/40 outline-none rounded px-1.5 py-1'

export default function Devices() {
    const [devices, setDevices] = useState<TapTraceDevice[] | null>(null)
    const [vehicles, setVehicles] = useState<Vehicle[]>([])
    const [error, setError] = useState<string | null>(null)
    const [formOpen, setFormOpen] = useState(false)
    const [editing, setEditing] = useState<TapTraceDevice | null>(null)
    const [code, setCode] = useState('')
    const [vehicleId, setVehicleId] = useState('')
    const [simNumber, setSimNumber] = useState('')
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const [busyId, setBusyId] = useState<string | null>(null)
    const [registeredCode, setRegisteredCode] = useState<string | null>(null)

    const refresh = useCallback(async () => {
        try {
            const [deviceList, vehicleList] = await Promise.all([getDevices(), getVehicles()])
            setDevices(deviceList)
            setVehicles(vehicleList)
            setError(null)
        } catch {
            setError('Could not load TapTrace units.')
        }
    }, [])

    useEffect(() => {
        // setTimeout(…, 0) defers this off the effect's synchronous call stack -
        // see the same pattern/reasoning in StatusFooter.tsx.
        const timeout = setTimeout(refresh, 0)
        return () => clearTimeout(timeout)
    }, [refresh])

    function openForm(device: TapTraceDevice | null) {
        setEditing(device)
        setCode(device?.device_code ?? suggestCode(devices ?? []))
        setVehicleId(device?.vehicle_id ?? '')
        setSimNumber(device?.sim_number ?? '')
        setFormError(null)
        setRegisteredCode(null)
        setFormOpen(true)
    }

    async function handleSubmit() {
        if (!editing && !CODE_PATTERN.test(code)) {
            setFormError('Unit code: 3-32 lowercase letters, digits or hyphens.')
            return
        }

        setSaving(true)
        setFormError(null)
        try {
            const details = { vehicle_id: vehicleId || null, sim_number: simNumber.trim() || null }
            if (editing) {
                await updateDevice(editing.device_id, details)
            } else {
                await registerDevice({ device_code: code, ...details })
                setRegisteredCode(code)
            }
            await refresh()
            setFormOpen(false)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the unit.')
        } finally {
            setSaving(false)
        }
    }

    // Runs one row action, then reloads. The backend's message is shown if it refuses,
    // e.g. reactivating a unit whose vehicle now has another one.
    async function runRowAction(deviceId: string, action: () => Promise<unknown>) {
        setBusyId(deviceId)
        try {
            await action()
            await refresh()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not update that unit.')
        } finally {
            setBusyId(null)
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

    // Which active unit already sits on a vehicle (not counting the one being edited).
    function unitOn(vehicle: Vehicle): TapTraceDevice | undefined {
        return devices?.find(
            (d) =>
                d.is_active &&
                d.vehicle_id === vehicle.vehicle_id &&
                d.device_id !== editing?.device_id
        )
    }

    return (
        <div className="max-w-5xl">
            <div className="flex items-center justify-between">
                <div>
                    <h1 className="text-xl font-semibold text-ink">TapTrace units</h1>
                    <p className="text-sm text-ink/50 mt-1">The readers fitted to vehicles.</p>
                </div>
                {!formOpen && (
                    <button
                        onClick={() => openForm(null)}
                        disabled={devices === null}
                        className="flex items-center gap-1.5 text-sm font-medium bg-brand text-white rounded-lg px-4 py-2 hover:bg-brand/90 disabled:opacity-50 transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2"
                    >
                        <Plus className="h-4 w-4" aria-hidden="true" />
                        Register unit
                    </button>
                )}
            </div>

            {error && (
                <div className="text-sm text-alert bg-alert/10 border border-alert/20 rounded-lg px-3 py-2 mt-4">
                    {error}
                </div>
            )}

            {registeredCode && (
                <div className="bg-surface border border-brand/40 rounded-xl p-5 mt-5 text-sm text-ink">
                    <h2 className="font-semibold">{registeredCode} registered. Two steps left:</h2>
                    <ol className="list-decimal pl-5 mt-2 space-y-1 text-ink/70">
                        <li>
                            In flespi, create an ACL token that may publish to{' '}
                            <code className="font-mono">movio/taptrace/{registeredCode}/+</code> and
                            subscribe to{' '}
                            <code className="font-mono">movio/taptrace/{registeredCode}/reply</code>
                            .
                        </li>
                        <li>
                            Put the code and the token in the reader&apos;s{' '}
                            <code className="font-mono">secrets.h</code>, upload the firmware, and
                            label the box.
                        </li>
                    </ol>
                </div>
            )}

            {formOpen && (
                <div className="bg-surface border border-line rounded-xl p-5 mt-5">
                    <h2 className="text-sm font-semibold text-ink mb-3">
                        {editing ? `Edit ${editing.device_code}` : 'Register unit'}
                    </h2>

                    <div className="flex gap-3">
                        <div className="flex-1">
                            <label
                                htmlFor="device-code"
                                className="block text-xs font-medium text-ink/60 mb-1"
                            >
                                Unit code {editing && '(cannot change)'}
                            </label>
                            <input
                                id="device-code"
                                type="text"
                                value={code}
                                disabled={editing !== null}
                                onChange={(e) => setCode(e.target.value)}
                                className={`${inputClass} font-mono`}
                            />
                        </div>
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
                            className="text-sm font-medium bg-brand text-white rounded-lg px-4 py-2 hover:bg-brand/90 disabled:opacity-50 transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2"
                        >
                            {saving ? 'Saving…' : editing ? 'Save changes' : 'Register unit'}
                        </button>
                        <button
                            onClick={() => setFormOpen(false)}
                            disabled={saving}
                            className="text-sm font-medium text-ink/70 hover:text-ink transition-colors px-4 py-2 focus-visible:ring-2 focus-visible:ring-brand/40 outline-none rounded-lg"
                        >
                            Cancel
                        </button>
                    </div>
                </div>
            )}

            <div className="bg-surface border border-line rounded-xl overflow-x-auto mt-5">
                {devices && devices.length === 0 ? (
                    <p className="text-sm text-ink/50 px-4 py-8 text-center">
                        No units registered yet.
                    </p>
                ) : (
                    <table className="w-full text-sm">
                        <thead>
                            <tr className="text-left text-xs text-ink/40 border-b border-line">
                                <th className="font-medium px-4 py-2.5">Unit</th>
                                <th className="font-medium px-4 py-2.5">Vehicle</th>
                                <th className="font-medium px-4 py-2.5">Hardware</th>
                                <th className="font-medium px-4 py-2.5">Last seen</th>
                                <th className="font-medium px-4 py-2.5">Status</th>
                                <th className="font-medium px-4 py-2.5"></th>
                            </tr>
                        </thead>
                        <tbody>
                            {(devices ?? []).map((d) => (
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
                                            {HARDWARE_FIELDS.some((f) => d[f]) ? (
                                                HARDWARE_FIELDS.filter((f) => d[f]).map((f) => (
                                                    <span key={f} className="block">
                                                        {HARDWARE_LABELS[f]}{' '}
                                                        <span className="font-mono">{d[f]}</span>
                                                    </span>
                                                ))
                                            ) : (
                                                <span className="text-ink/40">
                                                    Not reported yet
                                                </span>
                                            )}
                                            {d.firmware_version && (
                                                <span className="block">
                                                    Firmware {d.firmware_version}
                                                </span>
                                            )}
                                        </td>
                                        <td className="px-4 py-3 text-ink/60">
                                            {d.last_seen ? timeAgo(d.last_seen) : 'Never'}
                                        </td>
                                        <td className="px-4 py-3">
                                            <span
                                                className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                                                    d.is_active
                                                        ? 'text-brand bg-brand/10'
                                                        : 'text-ink/50 bg-ink/5'
                                                }`}
                                            >
                                                {d.is_active ? 'Active' : 'Deactivated'}
                                            </span>
                                        </td>
                                        <td className="px-4 py-3 text-right whitespace-nowrap">
                                            <button
                                                onClick={() => openForm(d)}
                                                className={`${linkButtonClass} text-brand hover:text-brand/80`}
                                            >
                                                Edit
                                            </button>
                                            <button
                                                onClick={() =>
                                                    runRowAction(d.device_id, () =>
                                                        updateDevice(d.device_id, {
                                                            is_active: !d.is_active,
                                                        })
                                                    )
                                                }
                                                disabled={busyId === d.device_id}
                                                className={`${linkButtonClass} text-ink/60 hover:text-ink ml-3`}
                                            >
                                                {d.is_active ? 'Deactivate' : 'Reactivate'}
                                            </button>
                                        </td>
                                    </tr>

                                    {d.pending_hardware && (
                                        <tr className="border-b border-line last:border-0 bg-alert/10">
                                            <td colSpan={6} className="px-4 py-3">
                                                <div className="flex items-center justify-between gap-4">
                                                    <div className="flex items-start gap-2 text-alert">
                                                        <AlertTriangle
                                                            className="h-4 w-4 mt-0.5 shrink-0"
                                                            aria-hidden="true"
                                                        />
                                                        <div>
                                                            <p className="font-medium">
                                                                {d.device_code} reports different
                                                                hardware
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
                                                                        {d.pending_hardware?.[f]}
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
                )}
            </div>
        </div>
    )
}
