import type { ReactNode } from 'react'
import { ArrowLeft } from 'lucide-react'
import { IconButton } from '../ui/Button'

// The top of a detail view inside the side panel, with the way back to its list.
export function PanelHeader({
    title,
    subtitle,
    onBack,
    children,
}: {
    title: ReactNode
    subtitle?: ReactNode
    onBack: () => void
    children?: ReactNode
}) {
    return (
        <div className="border-outline-variant flex items-start gap-2 border-b py-3 pr-5 pl-2.5">
            <IconButton icon={ArrowLeft} label="Back to the list" onClick={onBack} />
            <div className="min-w-0 flex-1 pt-1">
                <h2 className="text-base font-semibold break-words">{title}</h2>
                {subtitle && <p className="text-on-surface-variant text-xs">{subtitle}</p>}
            </div>
            {children && <div className="pt-1.5">{children}</div>}
        </div>
    )
}
