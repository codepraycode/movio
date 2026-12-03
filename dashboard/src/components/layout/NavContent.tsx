import { NavLink } from 'react-router-dom'
import { navItemsFor } from './nav-items'
import { useAuth } from '../../hooks/useAuth'
import { SystemStatus } from './SystemStatus'
import { LogoMark, Wordmark } from '../Logo'
import { useFleet } from '../../hooks/useFleet'
import { useSimulatorEnabled } from '../../hooks/useSimulatorEnabled'
import { cn } from '../../lib/cn'

// The sidebar's contents (wide screens). Phones use BottomNav instead.
export function NavContent() {
    const { openComplaints, deletionRequests } = useFleet()
    const counts = { openComplaints, deletionRequests }
    const { user } = useAuth()
    const items = navItemsFor(!!user?.is_super_admin, useSimulatorEnabled())

    return (
        <div className="flex h-full flex-col">
            <div className="flex h-16 shrink-0 items-center gap-2.5 px-5">
                <LogoMark className="h-8 w-8" />
                <div className="leading-tight">
                    <Wordmark className="text-[17px]" />
                    <p className="text-on-surface-variant text-[11px]">Transport admin</p>
                </div>
            </div>

            <nav aria-label="Main" className="flex-1 space-y-1 overflow-y-auto px-3 pt-1 pb-3">
                {items.map(({ label, to, icon: Icon, badge }) => {
                    const count = badge && counts[badge]
                    return (
                        <NavLink
                            key={to}
                            to={to}
                            // The sub-pages of a module (a unit under Fleet) keep their module lit.
                            end={to === '/'}
                            className={({ isActive }) =>
                                cn(
                                    'flex h-11 items-center gap-3 rounded-full px-4 font-medium transition-colors',
                                    isActive
                                        ? 'bg-secondary-container text-on-secondary-container'
                                        : 'text-on-surface-variant hover:bg-surface-container hover:text-on-surface'
                                )
                            }
                        >
                            <Icon className="h-4.5 w-4.5 shrink-0" aria-hidden="true" />
                            <span className="truncate">{label}</span>
                            {!!count && (
                                <span
                                    title={`${count} open`}
                                    className="bg-error ml-auto min-w-5 rounded-full px-1.5 text-center font-mono text-[11px] leading-5 text-white"
                                >
                                    {count}
                                </span>
                            )}
                        </NavLink>
                    )
                })}
            </nav>

            <div className="p-3">
                <SystemStatus />
            </div>
        </div>
    )
}
