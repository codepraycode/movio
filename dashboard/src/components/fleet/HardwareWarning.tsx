import { AlertTriangle } from 'lucide-react'
import type { TapTraceDevice } from '../../lib/api'
import { Button } from '../ui/Button'
import { HARDWARE_FIELDS, HARDWARE_LABELS } from './hardware'

// A registered unit reported a board, modem or SIM different from the one saved.
// It keeps working; an admin confirms the change once they know the part was replaced.
export function HardwareWarning({
    device,
    busy,
    onAccept,
}: {
    device: TapTraceDevice
    busy: boolean
    onAccept: () => void
}) {
    return (
        <div className="bg-warning-container text-on-warning-container flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3">
            <div className="flex items-start gap-2.5">
                <AlertTriangle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
                <div>
                    <p className="font-medium">{device.device_code} reports different hardware</p>
                    {HARDWARE_FIELDS.filter((f) => device.pending_hardware?.[f]).map((f) => (
                        <p key={f} className="text-xs">
                            {HARDWARE_LABELS[f]}: saved{' '}
                            <span className="font-mono">{device[f] ?? 'none'}</span>, now{' '}
                            <span className="font-mono">{device.pending_hardware?.[f]}</span>
                        </p>
                    ))}
                </div>
            </div>
            <Button
                size="sm"
                variant="outlined"
                className="bg-surface-lowest"
                disabled={busy}
                onClick={onAccept}
            >
                Accept new hardware
            </Button>
        </div>
    )
}
