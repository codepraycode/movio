import {
    BarChart3,
    Bus,
    Cpu,
    Leaf,
    Map,
    MessageSquare,
    Radio,
    Route,
    ShieldCheck,
    Users,
    type LucideIcon,
} from 'lucide-react'

export interface NavItem {
    label: string
    to: string
    icon: LucideIcon
    superAdminOnly?: boolean
    badge?: 'openComplaints'
}

// Grouped by what the admin is doing. Screen names match the report.
export const NAV_GROUPS: { title: string; items: NavItem[] }[] = [
    {
        title: 'Operations',
        items: [
            { label: 'Fleet Map', to: '/', icon: Map },
            { label: 'Trip Monitoring', to: '/trips', icon: Radio },
            {
                label: 'Complaints',
                to: '/complaints',
                icon: MessageSquare,
                badge: 'openComplaints',
            },
        ],
    },
    {
        title: 'Fleet',
        items: [
            { label: 'Vehicles', to: '/vehicles', icon: Bus },
            { label: 'Driver Assignment', to: '/driver-assignment', icon: Users },
            { label: 'Routes', to: '/routes', icon: Route },
            { label: 'TapTrace Units', to: '/devices', icon: Cpu },
        ],
    },
    {
        title: 'Insights',
        items: [
            { label: 'Ridership', to: '/reports/ridership', icon: BarChart3 },
            { label: 'Sustainability', to: '/sustainability', icon: Leaf },
        ],
    },
    {
        title: 'Access',
        items: [{ label: 'Admins', to: '/admins', icon: ShieldCheck, superAdminOnly: true }],
    },
]
