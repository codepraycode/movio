import {
    BarChart3,
    Bus,
    FlaskConical,
    History,
    Leaf,
    Map,
    Settings,
    Users,
    type LucideIcon,
} from 'lucide-react'

export interface NavItem {
    label: string
    to: string
    icon: LucideIcon
    badge?: 'openComplaints' | 'deletionRequests'
}

// One entry per module: what happens now, what it runs on, what it adds up to.
export const NAV_ITEMS: NavItem[] = [
    { label: 'Control Room', to: '/', icon: Map, badge: 'openComplaints' },
    { label: 'Fleet', to: '/fleet', icon: Bus },
    { label: 'Analytics', to: '/analytics', icon: BarChart3 },
    { label: 'Sustainability', to: '/sustainability', icon: Leaf },
    { label: 'Settings', to: '/settings', icon: Settings, badge: 'deletionRequests' },
]

// Shown only when the backend has SIMULATOR_ENABLED=true (local testing, never deployed).
export const SIMULATOR_NAV_ITEM: NavItem = {
    label: 'Simulator',
    to: '/simulator',
    icon: FlaskConical,
}

// Everyone who joined, with contact details: shown to the super admin only (the
// backend refuses anyone else too).
export const PEOPLE_NAV_ITEM: NavItem = { label: 'People', to: '/people', icon: Users }

// Recorded trips played again on the maps: the super admin decides what the public sees.
export const REPLAYS_NAV_ITEM: NavItem = { label: 'Replays', to: '/replays', icon: History }

// The navigation for this admin: People and Replays after Analytics for the super admin.
export function navItemsFor(isSuperAdmin: boolean, simulator: boolean): NavItem[] {
    const items = [...NAV_ITEMS]
    if (isSuperAdmin) items.splice(3, 0, PEOPLE_NAV_ITEM, REPLAYS_NAV_ITEM)
    if (simulator) items.push(SIMULATOR_NAV_ITEM)
    return items
}
