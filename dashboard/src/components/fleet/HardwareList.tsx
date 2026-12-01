import type { TapTraceDevice } from '../../lib/api'
import { HARDWARE_FIELDS, HARDWARE_LABELS } from './hardware'

export function HardwareList({ device }: { device: TapTraceDevice }) {
    const reported = HARDWARE_FIELDS.filter((f) => device[f])
    return (
        <div className="text-on-surface-variant text-xs">
            {reported.length === 0 && <span className="block">Not reported yet</span>}
            {reported.map((f) => (
                <span key={f} className="block break-all">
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
