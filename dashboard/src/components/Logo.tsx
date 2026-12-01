import { useId } from 'react'
import { cn } from '../lib/cn'

// The MovIO mark: an "M" drawn as a route with a live GPS node. Same geometry as
// favicon.svg, the website's LogoMark and the app's MovioMark.
export function LogoMark({ className }: { className?: string }) {
    const id = useId()
    return (
        <svg viewBox="0 0 40 40" className={className} fill="none" aria-hidden="true">
            <defs>
                <linearGradient id={id} x1="0" y1="0" x2="1" y2="1">
                    <stop offset="0" stopColor="#22c55e" />
                    <stop offset="1" stopColor="#0f7a52" />
                </linearGradient>
            </defs>
            <rect width="40" height="40" rx="11" fill={`url(#${id})`} />
            <path
                d="M10 29 V14 L20 24 L30 14 V29"
                stroke="#fff"
                strokeWidth="3.2"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            <circle cx="20" cy="24" r="3.4" fill="#fff" />
            <circle cx="20" cy="24" r="1.7" fill="#0f7a52" />
        </svg>
    )
}

export function Wordmark({ className, onDark }: { className?: string; onDark?: boolean }) {
    return (
        <span className={cn('font-semibold tracking-tight', className)}>
            Mov<span className={onDark ? 'text-[#6ee7b7]' : 'text-primary'}>IO</span>
        </span>
    )
}
