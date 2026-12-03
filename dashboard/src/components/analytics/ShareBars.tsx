import { formatShare } from '../../lib/format'

// One bar per step, each as a share of the same whole (e.g. every passenger account).
export function ShareBars({
    steps,
    whole,
}: {
    steps: { label: string; value: number }[]
    whole: number
}) {
    return (
        <ul className="space-y-3 px-5 pb-5">
            {steps.map((step) => (
                <li key={step.label}>
                    <div className="flex items-baseline justify-between gap-3 text-sm">
                        <span>{step.label}</span>
                        <span className="text-on-surface-variant font-mono text-xs">
                            {formatShare(step.value, whole)}
                        </span>
                    </div>
                    <div className="bg-surface-container mt-1 h-2 overflow-hidden rounded-full">
                        <div
                            className="bg-primary h-full rounded-full"
                            style={{ width: whole > 0 ? `${(step.value / whole) * 100}%` : 0 }}
                        />
                    </div>
                </li>
            ))}
        </ul>
    )
}
