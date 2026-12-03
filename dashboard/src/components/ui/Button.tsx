import type { ButtonHTMLAttributes } from 'react'
import { Loader2, type LucideIcon } from 'lucide-react'
import { cn } from '../../lib/cn'

// Material 3 button roles: filled (the one main action on a view), tonal,
// outlined, text (row actions), plus the destructive versions.
type Variant = 'filled' | 'tonal' | 'outlined' | 'text' | 'danger' | 'dangerText'

interface ButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    variant?: Variant
    size?: 'sm' | 'md'
    icon?: LucideIcon
    loading?: boolean
}

const VARIANTS: Record<Variant, string> = {
    filled: 'bg-primary text-on-primary hover:bg-primary-hover',
    tonal: 'bg-secondary-container text-on-secondary-container hover:bg-primary-container',
    outlined: 'border border-outline-variant text-primary hover:bg-surface-low',
    text: 'text-primary hover:bg-primary/8',
    danger: 'bg-error text-white hover:bg-error/90',
    dangerText: 'text-error hover:bg-error/8',
}

export function Button({
    variant = 'filled',
    size = 'md',
    icon: Icon,
    loading,
    disabled,
    className,
    children,
    type = 'button',
    ...props
}: ButtonProps) {
    const iconClass = size === 'sm' ? 'h-3.5 w-3.5' : 'h-4 w-4'
    return (
        <button
            type={type}
            disabled={disabled || loading}
            className={cn(
                'inline-flex shrink-0 items-center justify-center gap-2 rounded-full font-medium whitespace-nowrap transition-colors disabled:cursor-not-allowed disabled:opacity-45',
                size === 'sm' ? 'h-10 px-3 text-[13px] lg:h-8' : 'h-11 px-5 text-sm lg:h-10',
                VARIANTS[variant],
                className
            )}
            {...props}
        >
            {loading ? (
                <Loader2 className={cn(iconClass, 'animate-spin')} aria-hidden="true" />
            ) : (
                Icon && <Icon className={iconClass} aria-hidden="true" />
            )}
            {children}
        </button>
    )
}

interface IconButtonProps extends ButtonHTMLAttributes<HTMLButtonElement> {
    icon: LucideIcon
    label: string // read by screen readers and shown as a tooltip
}

export function IconButton({ icon: Icon, label, className, ...props }: IconButtonProps) {
    return (
        <button
            type="button"
            aria-label={label}
            title={label}
            className={cn(
                'text-on-surface-variant hover:bg-on-surface/8 inline-flex h-11 w-11 shrink-0 items-center justify-center rounded-full transition-colors disabled:cursor-not-allowed disabled:opacity-35 lg:h-9 lg:w-9',
                className
            )}
            {...props}
        >
            <Icon className="h-4.5 w-4.5" aria-hidden="true" />
        </button>
    )
}
