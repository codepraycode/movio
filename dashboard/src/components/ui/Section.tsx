import type { ReactNode } from 'react'
import { Card } from './Page'

// A titled card: the unit of the report and settings screens.
export function Section({
    title,
    description,
    action,
    flush,
    children,
}: {
    title: string
    description?: ReactNode
    action?: ReactNode
    flush?: boolean // tables run edge to edge
    children: ReactNode
}) {
    return (
        <Card className="min-w-0">
            <div className="flex flex-wrap items-start justify-between gap-3 px-5 pt-4 pb-3">
                <div className="min-w-0">
                    <h2 className="text-base font-semibold">{title}</h2>
                    {description && (
                        <p className="text-on-surface-variant mt-0.5 text-xs leading-relaxed">
                            {description}
                        </p>
                    )}
                </div>
                {action}
            </div>
            <div className={flush ? 'overflow-x-auto' : 'px-5 pb-5'}>{children}</div>
        </Card>
    )
}
