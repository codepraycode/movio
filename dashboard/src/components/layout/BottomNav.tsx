import { NavLink } from 'react-router-dom'
import { navItemsFor } from './nav-items'
import { useFleet } from '../../hooks/useFleet'
import { useSimulatorEnabled } from '../../hooks/useSimulatorEnabled'
import { cn } from '../../lib/cn'

// The phone's main navigation: the five modules in reach of a thumb. From `lg` up the
// sidebar (NavContent) does this job.
export function BottomNav() {
    const { openComplaints, deletionRequests } = useFleet()
    const counts = { openComplaints, deletionRequests }
    // People (super admin) lives in the account sheet on phones: six tabs don't fit.
    const items = navItemsFor(false, useSimulatorEnabled())

    return (
        <nav
            aria-label="Main"
            className="border-outline-variant bg-surface-lowest flex shrink-0 border-t pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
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
                                'flex min-w-0 flex-1 flex-col items-center gap-1 px-0.5 pt-2.5 pb-2 text-[11px] font-medium tracking-tight transition-colors',
                                isActive ? 'text-on-surface' : 'text-on-surface-variant'
                            )
                        }
                    >
                        {({ isActive }) => (
                            <>
                                <span
                                    className={cn(
                                        'relative flex h-8 w-14 items-center justify-center rounded-full transition-colors',
                                        isActive &&
                                            'bg-secondary-container text-on-secondary-container'
                                    )}
                                >
                                    <Icon className="h-5 w-5" aria-hidden="true" />
                                    {!!count && (
                                        <span
                                            title={`${count} open`}
                                            className="bg-error absolute top-0 right-1 min-w-4 rounded-full px-1 text-center font-mono text-[10px] leading-4 text-white"
                                        >
                                            {count}
                                        </span>
                                    )}
                                </span>
                                <span className="max-w-full truncate">{label}</span>
                            </>
                        )}
                    </NavLink>
                )
            })}
        </nav>
    )
}
