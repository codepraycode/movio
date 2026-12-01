import type { ReactNode } from 'react'
import type { LucideIcon } from 'lucide-react'

export function EmptyState({
    icon: Icon,
    title,
    children,
}: {
    icon: LucideIcon
    title: string
    children?: ReactNode
}) {
    return (
        <div className="flex flex-col items-center px-6 py-12 text-center">
            <span className="bg-surface-container text-on-surface-variant flex h-12 w-12 items-center justify-center rounded-full">
                <Icon className="h-5 w-5" aria-hidden="true" />
            </span>
            <p className="mt-3 font-medium">{title}</p>
            {children && (
                <p className="text-on-surface-variant mt-1 max-w-sm leading-relaxed">{children}</p>
            )}
        </div>
    )
}

// Placeholder rows while the first load is in flight.
export function LoadingRows({ rows = 4 }: { rows?: number }) {
    return (
        <div role="status" aria-label="Loading" className="divide-outline-variant divide-y">
            {Array.from({ length: rows }, (_, i) => (
                <div key={i} className="flex animate-pulse gap-6 px-4 py-4">
                    <div className="bg-surface-container h-4 w-28 rounded" />
                    <div className="bg-surface-container h-4 flex-1 rounded" />
                    <div className="bg-surface-container h-4 w-16 rounded" />
                </div>
            ))}
        </div>
    )
}
