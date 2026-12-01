import { AlertCircle, CheckCircle2, Clock, type LucideIcon } from 'lucide-react'
import type { ComplaintStatus } from './api'
import type { Tone } from '../components/ui/StatusChip'

export const COMPLAINT_STATUS: Record<
    ComplaintStatus,
    { label: string; tone: Tone; icon: LucideIcon }
> = {
    open: { label: 'Open', tone: 'error', icon: AlertCircle },
    under_review: { label: 'Under review', tone: 'warning', icon: Clock },
    resolved: { label: 'Resolved', tone: 'neutral', icon: CheckCircle2 },
}
