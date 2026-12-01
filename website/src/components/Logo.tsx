import { useId } from 'react'
import { cn } from '@/lib/utils'

/**
 * MovIO logomark - an "M" drawn as a route with a GPS node at its junction.
 * The same geometry as favicon.svg, the dashboard and the app. The gradient is
 * used here and nowhere else.
 */
export function LogoMark({ className }: { className?: string }) {
    const id = useId()
    return (
        <svg viewBox="0 0 40 40" className={className} role="img" aria-label="MovIO" fill="none">
            <defs>
                <linearGradient id={`${id}-bg`} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#22c55e" />
                    <stop offset="1" stopColor="#0f7a52" />
                </linearGradient>
            </defs>
            <rect width="40" height="40" rx="11" fill={`url(#${id}-bg)`} />
            <path
                d="M10 29 V14 L20 24 L30 14 V29"
                stroke="white"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx="20" cy="24" r="3.4" fill="white" />
            <circle cx="20" cy="24" r="1.7" fill="#0f7a52" />
        </svg>
    )
}

interface LogoProps {
    className?: string
    /** On the deep brand colour, for example the footer. */
    onDark?: boolean
}

/** Full lockup: mark + wordmark. */
export function Logo({ className, onDark }: LogoProps) {
    return (
        <span className={cn('inline-flex items-center gap-2', className)}>
            <LogoMark className="h-8 w-8" />
            <span
                className={cn(
                    'text-xl font-semibold tracking-tight',
                    onDark ? 'text-white' : 'text-neutral-900',
                )}
            >
                Mov<span className={onDark ? 'text-brand-300' : 'text-brand-600'}>IO</span>
            </span>
        </span>
    )
}
