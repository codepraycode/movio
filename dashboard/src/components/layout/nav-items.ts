import { BarChart3, Bus, FlaskConical, Leaf, Map, Settings, type LucideIcon } from 'lucide-react'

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
