import { useEffect, useRef, useState } from 'react'
import { Outlet, useLocation } from 'react-router-dom'
import { NavContent } from './NavContent'
import { TopBar } from './TopBar'
import { FleetProvider } from '../../contexts/FleetProvider'

export function DashboardLayout() {
    const location = useLocation()
    const [menuOpen, setMenuOpen] = useState(false)

    return (
        <FleetProvider>
            <div className="flex h-dvh">
                <aside className="border-outline-variant bg-surface-low hidden w-64 shrink-0 border-r lg:block">
                    <NavContent />
                </aside>

                {menuOpen && <MobileMenu onClose={() => setMenuOpen(false)} />}

                <div className="flex min-w-0 flex-1 flex-col">
                    <TopBar onMenu={() => setMenuOpen(true)} />
                    {/* Keyed by path so each page starts at the top. */}
                    <main key={location.pathname} className="min-h-0 flex-1 overflow-y-auto">
                        <Outlet />
                    </main>
                </div>
            </div>
        </FleetProvider>
    )
}

// The same drawer as a modal <dialog> on narrow screens.
function MobileMenu({ onClose }: { onClose: () => void }) {
    const ref = useRef<HTMLDialogElement>(null)

    useEffect(() => {
        const dialog = ref.current
        if (dialog && !dialog.open) dialog.showModal()
        return () => dialog?.close()
    }, [])

    return (
        <dialog
            ref={ref}
            aria-label="Menu"
            onCancel={(e) => {
                e.preventDefault()
                onClose()
            }}
            // A click on the dialog element itself is a click on the backdrop.
            onClick={(e) => e.target === e.currentTarget && onClose()}
            className="bg-surface-low text-on-surface m-0 h-dvh max-h-none w-72 max-w-[85vw] rounded-r-2xl p-0 lg:hidden"
        >
            <NavContent onNavigate={onClose} />
        </dialog>
    )
}
