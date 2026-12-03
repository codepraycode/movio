import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

// Standard page frame: title, one line of context, and at most one main action.
export function Page({
    title,
    description,
    action,
    back,
    narrow,
    children,
}: {
    title: string
    description: ReactNode
    action?: ReactNode
    back?: ReactNode // a link above the title, for a page opened from a list
    narrow?: boolean
    children: ReactNode
}) {
    return (
        <div className={cn('mx-auto w-full p-4 sm:p-6 lg:p-8', narrow ? 'max-w-4xl' : 'max-w-6xl')}>
            {/* React 19 moves <title> into <head>. */}
            <title>{`${title} · MovIO Admin`}</title>
            {back && <div className="mb-3">{back}</div>}
            <div className="mb-4 flex flex-wrap items-end justify-between gap-3 sm:mb-6 sm:gap-4">
                <div>
                    <h1 className="text-[22px] font-semibold tracking-tight">{title}</h1>
                    <p className="text-on-surface-variant mt-1">{description}</p>
                </div>
                {action}
            </div>
            <div className="space-y-4">{children}</div>
        </div>
    )
}

export function Card({ className, children }: { className?: string; children: ReactNode }) {
    return (
        <div
            className={cn(
                'bg-surface-lowest border-outline-variant overflow-hidden rounded-2xl border',
                className
            )}
        >
            {children}
        </div>
    )
}
