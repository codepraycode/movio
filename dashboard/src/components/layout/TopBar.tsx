import { Link } from 'react-router-dom'
import { LogOut, Menu, PanelLeftClose, PanelLeftOpen } from 'lucide-react'
import { IconButton } from '../ui/Button'
import { LogoMark } from '../Logo'
import { useAuth } from '../../hooks/useAuth'
import { useFleet } from '../../hooks/useFleet'
import { useNow } from '../../hooks/useNow'
import { freshnessOf } from '../../lib/freshness'
import { cn } from '../../lib/cn'

export function TopBar({
    onMenu,
    navOpen,
    onToggleNav,
}: {
    onMenu: () => void
    navOpen: boolean
    onToggleNav: () => void
}) {
    const { logout, user } = useAuth()
    const name = user?.full_name ?? user?.username ?? ''

    return (
        <header className="border-outline-variant bg-surface-lowest flex h-16 shrink-0 items-center gap-3 border-b px-3 sm:px-6">
            <div className="flex items-center gap-1 lg:hidden">
                <IconButton icon={Menu} label="Open menu" onClick={onMenu} />
                <LogoMark className="h-7 w-7" />
            </div>

            {/* Wide screens only: narrow screens have the slide-out menu above. */}
            <IconButton
                icon={navOpen ? PanelLeftClose : PanelLeftOpen}
                label={navOpen ? 'Hide sidebar' : 'Show sidebar'}
                aria-expanded={navOpen}
                aria-controls="main-sidebar"
                onClick={onToggleNav}
                className="hidden lg:inline-flex"
            />

            <LiveStrip />

            {user && (
                <div className="ml-auto flex items-center gap-3">
                    <div className="hidden text-right leading-tight md:block">
                        <p className="text-[13px] font-medium">{name}</p>
                        <p className="text-on-surface-variant text-xs">
                            {user.is_super_admin ? 'Super admin' : 'Admin'}
                        </p>
                    </div>
                    <span
                        aria-hidden="true"
                        className="bg-primary-container text-on-primary-container flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[13px] font-semibold uppercase"
                    >
                        {initialsOf(name)}
                    </span>
                    <IconButton icon={LogOut} label="Log out" onClick={logout} />
                </div>
            )}
        </header>
    )
}

// "Ada Obi" -> "AO", "ada.obi" -> "AO", "ada" -> "A". Usernames are split on their
// "." and "_" so they give two letters too.
function initialsOf(name: string) {
    const words = name.split(/[\s._-]+/).filter(Boolean)
    return words
        .slice(0, 2)
        .map((word) => word[0])
        .join('')
}

// What the fleet is doing right now, visible from every page.
function LiveStrip() {
    const { trips, connected, openComplaints } = useFleet()
    const now = useNow()

    const onBoard = trips?.reduce((sum, t) => sum + t.passenger_count, 0)
    const reporting = trips?.filter((t) => freshnessOf(t.last_location_at, now) === 'live').length

    return (
        <div className="flex min-w-0 items-center gap-5 overflow-x-auto">
            <span
                title={
                    connected
                        ? 'Receiving live updates'
                        : 'Live updates interrupted. Figures refresh every 20 seconds.'
                }
                className="border-outline-variant inline-flex h-7 shrink-0 items-center gap-2 rounded-full border px-3 text-xs font-medium"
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
                {connected ? 'Live feed' : 'Reconnecting'}
            </span>
            <Metric label="Ongoing trips" value={trips?.length} />
            <Metric label="On board" value={onBoard} />
            <Metric
                label="Reporting now"
                value={trips && `${reporting}/${trips.length}`}
                className="hidden sm:flex"
            />
            <Link to="/?view=complaints" className="hidden rounded hover:underline sm:block">
                <Metric label="Open complaints" value={openComplaints ?? undefined} />
            </Link>
        </div>
    )
}

function Metric({
    label,
    value,
    className,
}: {
    label: string
    value: number | string | null | undefined
    className?: string
}) {
    return (
        <span className={cn('flex shrink-0 items-baseline gap-1.5', className)}>
            <span className="font-mono text-[15px] font-medium">{value ?? '—'}</span>
            <span className="text-on-surface-variant text-xs">{label}</span>
        </span>
    )
}
