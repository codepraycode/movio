import { useEffect, useRef } from 'react'
import { ChevronRight, History, LogOut, Users } from 'lucide-react'
import { Link } from 'react-router-dom'
import { Button } from '../ui/Button'
import { SystemStatus } from './SystemStatus'
import { initialsOf } from './initials'

// Phones only: the account menu, a bottom sheet. It holds what the sidebar and top bar
// show on a laptop: who is signed in, the server's health, and Log out. The super
// admin's People and Replays pages are here too: a sixth tab would squeeze the bottom bar's labels.
export function AccountSheet({
    name,
    role,
    isSuperAdmin,
    onClose,
    onLogout,
}: {
    name: string
    role: string
    isSuperAdmin: boolean
    onClose: () => void
    onLogout: () => void
}) {
    const ref = useRef<HTMLDialogElement>(null)

    useEffect(() => {
        const dialog = ref.current
        if (dialog && !dialog.open) dialog.showModal()
        return () => dialog?.close()
    }, [])

    return (
        <dialog
            ref={ref}
            aria-label="Account"
            onCancel={(e) => {
                e.preventDefault()
                onClose()
            }}
            // A click on the dialog element itself is a click on the backdrop.
            onClick={(e) => e.target === e.currentTarget && onClose()}
            className="bg-surface-lowest text-on-surface animate-enter m-0 mt-auto w-full max-w-none rounded-t-[28px] p-0 pb-[env(safe-area-inset-bottom)] lg:hidden"
        >
            <div className="space-y-4 p-5">
                <div className="flex items-center gap-3">
                    <span
                        aria-hidden="true"
                        className="bg-primary-container text-on-primary-container flex h-11 w-11 shrink-0 items-center justify-center rounded-full text-sm font-semibold uppercase"
                    >
                        {initialsOf(name)}
                    </span>
                    <div className="min-w-0 leading-tight">
                        <p className="truncate font-medium">{name}</p>
                        <p className="text-on-surface-variant text-xs">{role}</p>
                    </div>
                </div>

                {isSuperAdmin &&
                    [
                        { to: '/people', label: 'People', icon: Users },
                        { to: '/replays', label: 'Replays', icon: History },
                    ].map(({ to, label, icon: Icon }) => (
                        <Link
                            key={to}
                            to={to}
                            onClick={onClose}
                            className="border-outline-variant hover:bg-surface-low flex h-12 items-center gap-3 rounded-2xl border px-4 font-medium"
                        >
                            <Icon className="h-5 w-5" aria-hidden="true" />
                            <span className="flex-1">{label}</span>
                            <ChevronRight
                                className="text-on-surface-variant h-4 w-4"
                                aria-hidden="true"
                            />
                        </Link>
                    ))}

                <SystemStatus />

                <div className="grid grid-cols-2 gap-2">
                    <Button variant="outlined" onClick={onClose}>
                        Close
                    </Button>
                    <Button variant="danger" icon={LogOut} onClick={onLogout}>
                        Log out
                    </Button>
                </div>
            </div>
        </dialog>
    )
}
