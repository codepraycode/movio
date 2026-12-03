import type { ReactNode } from 'react'

// One labelled value in a unit's details: the label small and grey, the value below it.
export function Fact({ label, children }: { label: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <dt className="text-on-surface-variant text-xs">{label}</dt>
            <dd className="mt-0.5 text-sm break-words">{children}</dd>
        </div>
    )
}
