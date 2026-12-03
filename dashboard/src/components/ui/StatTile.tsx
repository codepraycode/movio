import type { ReactNode } from 'react'

// Label, value, optional context. Big figures use the sans face with its normal
// proportional digits; monospace is for table columns.
export function StatTile({
    label,
    value,
    note,
}: {
    label: string
    value: ReactNode
    note?: ReactNode
}) {
    return (
        <div className="bg-surface-lowest border-outline-variant min-w-0 rounded-2xl border px-4 py-3 sm:px-5 sm:py-4">
            <p className="text-on-surface-variant text-[13px]">{label}</p>
            <p className="mt-1 text-2xl leading-tight font-semibold break-words sm:text-[28px]">
                {value}
            </p>
            {note && <p className="text-on-surface-variant mt-1 text-xs break-words">{note}</p>}
        </div>
    )
}
