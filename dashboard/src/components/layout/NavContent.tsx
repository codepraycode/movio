import { NavLink } from 'react-router-dom'
import { NAV_GROUPS } from './nav-items'
import { SystemStatus } from './SystemStatus'
import { LogoMark, Wordmark } from '../Logo'
import { useAuth } from '../../hooks/useAuth'
import { useFleet } from '../../hooks/useFleet'
import { cn } from '../../lib/cn'

// The navigation drawer's contents, shared by the fixed sidebar (wide screens)
// and the slide-out menu (narrow screens).
export function NavContent({ onNavigate }: { onNavigate?: () => void }) {
    const { user } = useAuth()
    const { openComplaints } = useFleet()

    return (
        <div className="flex h-full flex-col">
            <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
                <LogoMark className="h-8 w-8" />
                <div className="leading-tight">
                    <Wordmark className="text-[17px]" />
                    <p className="text-on-surface-variant text-[11px]">Transport admin</p>
                </div>
            </div>

            <nav aria-label="Main" className="flex-1 overflow-y-auto px-3 pb-3">
                {NAV_GROUPS.map((group) => {
                    const items = group.items.filter(
                        (item) => !item.superAdminOnly || user?.is_super_admin
                    )
                    if (items.length === 0) return null
                    return (
                        <div key={group.title} className="mt-4 first:mt-1">
                            <p className="text-on-surface-variant px-4 pb-1 text-xs font-medium">
                                {group.title}
                            </p>
                            {items.map(({ label, to, icon: Icon, badge }) => (
                                <NavLink
                                    key={to}
                                    to={to}
                                    end
                                    onClick={onNavigate}
                                    className={({ isActive }) =>
                                        cn(
                                            'flex h-10 items-center gap-3 rounded-full px-4 font-medium transition-colors',
                                            isActive
                                                ? 'bg-secondary-container text-on-secondary-container'
                                                : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                                        )
                                    }
                                >
                                    <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                                    <span className="truncate">{label}</span>
                                    {badge === 'openComplaints' && !!openComplaints && (
                                        <span
                                            title={`${openComplaints} open`}
                                            className="bg-error ml-auto min-w-5 rounded-full px-1.5 text-center font-mono text-[11px] leading-5 text-white"
                                        >
                                            {openComplaints}
                                        </span>
                                    )}
                                </NavLink>
                            ))}
                        </div>
                    )
                })}
            </nav>

            <div className="p-3">
                <SystemStatus />
            </div>
        </div>
    )
}
