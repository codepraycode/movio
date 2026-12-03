import { useEffect, useRef } from 'react'
import { LogOut } from 'lucide-react'
import { Button } from '../ui/Button'
import { SystemStatus } from './SystemStatus'
import { initialsOf } from './initials'

// Phones only: the account menu, a bottom sheet. It holds what the sidebar and top bar
// show on a laptop: who is signed in, the server's health, and Log out.
export function AccountSheet({
    name,
    role,
    onClose,
    onLogout,
}: {
    name: string
    role: string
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
