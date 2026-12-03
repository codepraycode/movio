import { useState } from 'react'
import { ArrowRight } from 'lucide-react'
import { updateComplaintStatus, type Complaint, type ComplaintStatus } from '../lib/api'
import { Button } from './ui/Button'
import { StatusChip } from './ui/StatusChip'
import { useFleet } from '../hooks/useFleet'
import { useSnackbar } from '../hooks/useSnackbar'
import { COMPLAINT_STATUS } from '../lib/complaint'
import { formatDateTime, timeAgo } from '../lib/format'

// The next steps an admin can take from each status.
const NEXT_STEPS: Record<ComplaintStatus, { to: ComplaintStatus; label: string }[]> = {
    open: [
        { to: 'under_review', label: 'Start review' },
        { to: 'resolved', label: 'Mark resolved' },
    ],
    under_review: [
        { to: 'resolved', label: 'Mark resolved' },
        { to: 'open', label: 'Reopen' },
    ],
    resolved: [{ to: 'open', label: 'Reopen' }],
}

// One complaint with its next steps, wherever complaints are listed.
export function ComplaintItem({
    complaint,
    onChanged,
    onOpenTrip,
}: {
    complaint: Complaint
    onChanged: () => Promise<void> | void
    onOpenTrip?: (tripId: string) => void // omit when already looking at the trip
}) {
    const { refreshComplaints } = useFleet()
    const showSnackbar = useSnackbar()
    const [updating, setUpdating] = useState(false)
    const meta = COMPLAINT_STATUS[complaint.status]
    const c = complaint

    async function changeStatus(status: ComplaintStatus) {
        setUpdating(true)
        try {
            await updateComplaintStatus(c.complaint_id, status)
            await onChanged()
            refreshComplaints() // the counts in the top bar and sidebar
            showSnackbar(`Moved to “${COMPLAINT_STATUS[status].label}”.`)
        } catch {
            showSnackbar('Could not update that. Try again.', 'error')
        } finally {
            setUpdating(false)
        }
    }

    return (
        <li className="px-5 py-4">
            <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="min-w-0 font-medium break-words">
                    {c.student_id ? c.student_name : 'Guest'}
                </span>
                <StatusChip tone={meta.tone} icon={meta.icon}>
                    {meta.label}
                </StatusChip>
            </div>
            {!c.student_id && (
                <p className="text-on-surface-variant text-xs break-all">
                    {c.contact_email ?? c.contact_phone ?? 'No contact'}
                </p>
            )}

            <p className="mt-2 leading-relaxed break-words whitespace-pre-line">{c.description}</p>

            <p
                className="text-on-surface-variant mt-2 text-xs"
                title={formatDateTime(c.created_at)}
            >
                Sent {timeAgo(c.created_at)}
            </p>

            {c.trip_id && onOpenTrip && (
                <button
                    type="button"
                    onClick={() => onOpenTrip(c.trip_id!)}
                    className="text-primary mt-1 flex min-h-10 max-w-full items-center gap-1.5 rounded text-[13px] font-medium hover:underline lg:mt-2 lg:min-h-0"
                >
                    <span className="truncate">
                        Trip: <span className="font-mono">{c.plate_number}</span>
                        {c.trip_start_time && ` · ${formatDateTime(c.trip_start_time)}`}
                    </span>
                    <ArrowRight className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                </button>
            )}

            <div className="mt-3 flex flex-wrap gap-2">
                {NEXT_STEPS[c.status].map((step, i) => (
                    <Button
                        key={step.to}
                        size="sm"
                        variant={i === 0 ? 'tonal' : 'text'}
                        disabled={updating}
                        onClick={() => changeStatus(step.to)}
                    >
                        {step.label}
                    </Button>
                ))}
            </div>
        </li>
    )
}
