import { useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { BottomNav } from './BottomNav'
import { NavContent } from './NavContent'
import { TopBar } from './TopBar'
import { FleetProvider } from '../../contexts/FleetProvider'

const NAV_KEY = 'movio.sidebar'

export function DashboardLayout() {
    const location = useLocation()
    // The fixed sidebar on wide screens can be hidden to give pages more room. The
    // choice is remembered, so it is still hidden after a reload.
    const [navOpen, setNavOpen] = useState(() => localStorage.getItem(NAV_KEY) !== 'closed')
    const toggleNav = () => {
        localStorage.setItem(NAV_KEY, navOpen ? 'closed' : 'open')
        setNavOpen(!navOpen)
    }

    return (
        <FleetProvider>
            <div className="flex h-dvh">
                {navOpen && (
                    <aside
                        id="main-sidebar"
                        className="border-outline-variant bg-surface-low hidden w-64 shrink-0 border-r lg:block"
                    >
                        <NavContent />
                    </aside>
                )}

                <div className="flex min-w-0 flex-1 flex-col">
                    <TopBar navOpen={navOpen} onToggleNav={toggleNav} />
                    {/* Keyed by path so each page starts at the top. `overscroll-contain`
                        stops a downward swipe at the top of a list from reloading the page. */}
                    <main
                        key={location.pathname}
                        className="relative min-h-0 flex-1 overflow-y-auto overscroll-contain"
                    >
                        <Outlet />
                    </main>
                    <BottomNav />
                </div>
            </div>
        </FleetProvider>
    )
}
