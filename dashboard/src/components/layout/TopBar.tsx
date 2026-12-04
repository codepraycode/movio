import { useState } from 'react'
import { Link } from 'react-router-dom'
import { LogOut, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { IconButton } from '../ui/Button'
import { LogoMark } from '../Logo'
import { AccountSheet } from './AccountSheet'
import { initialsOf } from './initials'
import { useAuth } from '../../hooks/useAuth'
import { useFleet } from '../../hooks/useFleet'
import { useNow } from '../../hooks/useNow'
import { freshnessOf } from '../../lib/freshness'
import { cn } from '../../lib/cn'

export function TopBar({ navOpen, onToggleNav }: { navOpen: boolean; onToggleNav: () => void }) {
    const { logout, user } = useAuth()
    const [accountOpen, setAccountOpen] = useState(false)
    const name = user?.full_name ?? user?.username ?? ''
    const role = user?.is_super_admin ? 'Super admin' : 'Admin'

    return (
        <header className="border-outline-variant bg-surface-lowest flex h-14 shrink-0 items-center gap-3 border-b px-3 sm:px-6 lg:h-16">
            {/* Phones: the logo; the modules are in the bottom bar. */}
            <LogoMark className="h-8 w-8 shrink-0 lg:hidden" />

            {/* Wide screens only: narrow screens have the bottom bar. */}
            <IconButton
                icon={navOpen ? PanelLeftClose : PanelLeftOpen}
                label={navOpen ? 'Hide sidebar' : 'Show sidebar'}
                aria-expanded={navOpen}
                aria-controls="main-sidebar"
                onClick={onToggleNav}
                className="max-lg:hidden"
            />

            <LiveStrip />

            {user && (
                <div className="ml-auto flex shrink-0 items-center gap-3">
                    <div className="text-right leading-tight max-md:hidden">
                        <p className="text-[13px] font-medium">{name}</p>
                        <p className="text-on-surface-variant text-xs">{role}</p>
                    </div>
                    {/* Phones: the avatar opens the account sheet. */}
                    <button
                        type="button"
                        aria-label="Account"
                        aria-haspopup="dialog"
                        onClick={() => setAccountOpen(true)}
                        className="bg-primary-container text-on-primary-container flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold uppercase lg:hidden"
                    >
                        {initialsOf(name)}
                    </button>
                    <span
                        aria-hidden="true"
                        className="bg-primary-container text-on-primary-container flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold uppercase max-lg:hidden"
                    >
                        {initialsOf(name)}
                    </span>
                    <IconButton
                        icon={LogOut}
                        label="Log out"
                        onClick={logout}
                        className="max-lg:hidden"
                    />
                </div>
            )}

            {accountOpen && (
                <AccountSheet
                    name={name}
                    role={role}
                    isSuperAdmin={!!user?.is_super_admin}
                    onClose={() => setAccountOpen(false)}
                    onLogout={logout}
                />
            )}
        </header>
    )
}

// What the fleet is doing right now, visible from every page.
function LiveStrip() {
    const { trips: all, connected, openComplaints } = useFleet()
    const now = useNow()
    // Replays of recorded trips are not service: the strip counts live trips only.
    const trips = all?.filter((t) => !t.replay_of)

    const onBoard = trips?.reduce((sum, t) => sum + t.passenger_count, 0)
    const reporting = trips?.filter((t) => freshnessOf(t.last_location_at, now) === 'live').length

    return (
        <div className="flex min-w-0 items-center gap-3 overflow-hidden sm:gap-5">
            <span
                title={
                    connected
                        ? 'Receiving live updates'
                        : 'Live updates interrupted. Figures refresh every 20 seconds.'
                }
                className="border-outline-variant inline-flex h-7 shrink-0 items-center gap-2 rounded-full border px-2.5 text-xs font-medium sm:px-3"
            >
                <span className="relative flex h-2 w-2">
                    {connected && (
                        <span className="bg-live animate-live-pulse absolute inset-0 rounded-full" />
                    )}
                    <span
                        className={cn(
                            'relative h-2 w-2 rounded-full',
                            connected ? 'bg-live' : 'bg-delayed'
                        )}
                    />
                </span>
                {connected ? (
                    <>
                        <span className="sm:hidden">Live</span>
                        <span className="max-sm:hidden">Live feed</span>
                    </>
                ) : (
                    'Reconnecting'
                )}
            </span>
            <Metric label="Ongoing trips" short="trips" value={trips?.length} />
            <Metric label="On board" short="aboard" value={onBoard} />
            <Metric
                label="Reporting now"
                value={trips && `${reporting}/${trips.length}`}
                className="max-sm:hidden"
            />
            <Link to="/?view=complaints" className="rounded hover:underline max-sm:hidden">
                <Metric label="Open complaints" value={openComplaints ?? undefined} />
            </Link>
        </div>
    )
}

function Metric({
    label,
    short,
    value,
    className,
}: {
    label: string
    short?: string // shown instead of `label` on a phone
    value: number | string | null | undefined
    className?: string
}) {
    return (
        <span className={cn('flex shrink-0 items-baseline gap-1.5', className)}>
            <span className="font-mono text-[15px] font-medium">{value ?? '—'}</span>
            <span className="text-on-surface-variant text-xs">
                {short ? (
                    <>
                        <span className="sm:hidden">{short}</span>
                        <span className="max-sm:hidden">{label}</span>
                    </>
                ) : (
                    label
                )}
            </span>
        </span>
    )
}
