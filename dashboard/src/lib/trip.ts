import { CheckCircle2, Radio, XCircle, type LucideIcon } from 'lucide-react'
import type { TripStatus } from './api'
import type { Tone } from '../components/ui/StatusChip'

export const TRIP_STATUS: Record<TripStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
    active: { label: 'Ongoing', tone: 'positive', icon: Radio },
    completed: { label: 'Ended', tone: 'neutral', icon: CheckCircle2 },
    cancelled: { label: 'Cancelled', tone: 'error', icon: XCircle },
}
