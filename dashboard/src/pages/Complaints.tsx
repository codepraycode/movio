import { useState } from 'react'
import { AlertCircle, CheckCircle2, Clock, Inbox, type LucideIcon } from 'lucide-react'
import {
    getComplaints,
    updateComplaintStatus,
    type Complaint,
    type ComplaintStatus,
} from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Card, Page } from '../components/ui/Page'
import { Segmented } from '../components/ui/Segmented'
import { EmptyState, LoadingRows } from '../components/ui/States'
import { StatusChip, type Tone } from '../components/ui/StatusChip'
import { useFleet } from '../hooks/useFleet'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'
import { formatDateTime, timeAgo } from '../lib/format'

type Filter = ComplaintStatus | 'all'

const STATUS_META: Record<ComplaintStatus, { label: string; tone: Tone; icon: LucideIcon }> = {
    open: { label: 'Open', tone: 'error', icon: AlertCircle },
    under_review: { label: 'Under review', tone: 'warning', icon: Clock },
    resolved: { label: 'Resolved', tone: 'neutral', icon: CheckCircle2 },
}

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

const EMPTY_TITLE: Record<Filter, string> = {
    all: 'No complaints yet',
    open: 'No open complaints',
    under_review: 'Nothing under review',
    resolved: 'No resolved complaints',
}

const loadComplaints = () => getComplaints()

export default function Complaints() {
    const {
        data: complaints,
        error,
        refresh,
    } = useResource(loadComplaints, 'Could not load complaints.')
    const { refreshComplaints } = useFleet()
    const showSnackbar = useSnackbar()
    const [filter, setFilter] = useState<Filter>('all')
    const [updatingId, setUpdatingId] = useState<string | null>(null)

    const countOf = (status: ComplaintStatus) =>
        complaints?.filter((c) => c.status === status).length
    const visible = complaints?.filter((c) => filter === 'all' || c.status === filter)

    async function changeStatus(complaint: Complaint, status: ComplaintStatus) {
        setUpdatingId(complaint.complaint_id)
        try {
            await updateComplaintStatus(complaint.complaint_id, status)
            await refresh()
            refreshComplaints() // the open count in the top bar and sidebar
            showSnackbar(`Complaint moved to “${STATUS_META[status].label}”.`)
        } catch {
            showSnackbar('Could not update that complaint. Try again.', 'error')
        } finally {
            setUpdatingId(null)
        }
    }

    return (
        <Page title="Complaints" description="Reports from students and from the public website.">
            <Segmented
                label="Complaint status"
                value={filter}
                onChange={setFilter}
                options={[
                    { value: 'all', label: 'All', count: complaints?.length },
                    { value: 'open', label: 'Open', count: countOf('open') },
                    {
                        value: 'under_review',
                        label: 'Under review',
                        count: countOf('under_review'),
                    },
                    { value: 'resolved', label: 'Resolved', count: countOf('resolved') },
                ]}
            />

            {error && <Banner>{error}</Banner>}

            <Card>
                {!visible ? (
                    !error && <LoadingRows />
                ) : visible.length === 0 ? (
                    <EmptyState icon={Inbox} title={EMPTY_TITLE[filter]}>
                        New reports appear here as they are sent.
                    </EmptyState>
                ) : (
                    <ul className="divide-outline-variant divide-y">
                        {visible.map((c) => {
                            const meta = STATUS_META[c.status]
                            return (
                                <li key={c.complaint_id} className="px-5 py-4">
                                    <div className="flex flex-wrap items-center gap-x-3 gap-y-2">
                                        <span className="font-medium">
                                            {c.student_id ? c.student_name : 'Guest'}
                                        </span>
                                        {!c.student_id && (
                                            <span className="text-on-surface-variant">
                                                {c.contact_email ?? c.contact_phone ?? 'No contact'}
                                            </span>
                                        )}
                                        {c.category === 'account_deletion' && (
                                            <StatusChip tone="error">
                                                Account deletion request
                                            </StatusChip>
                                        )}
                                        <span className="ml-auto">
                                            <StatusChip tone={meta.tone} icon={meta.icon}>
                                                {meta.label}
                                            </StatusChip>
                                        </span>
                                    </div>

                                    <p className="mt-2 max-w-3xl leading-relaxed break-words whitespace-pre-line">
                                        {c.description}
                                    </p>

                                    <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                                        <p className="text-on-surface-variant text-xs">
                                            <span title={formatDateTime(c.created_at)}>
                                                Sent {timeAgo(c.created_at)}
                                            </span>
                                            {c.trip_id && (
                                                <>
                                                    {' · Trip '}
                                                    <span className="font-mono">
                                                        {c.trip_id.slice(0, 8)}
                                                    </span>
                                                </>
                                            )}
                                        </p>
                                        <div className="flex gap-2">
                                            {NEXT_STEPS[c.status].map((step, i) => (
                                                <Button
                                                    key={step.to}
                                                    size="sm"
                                                    variant={i === 0 ? 'tonal' : 'text'}
                                                    disabled={updatingId === c.complaint_id}
                                                    onClick={() => changeStatus(c, step.to)}
                                                >
                                                    {step.label}
                                                </Button>
                                            ))}
                                        </div>
                                    </div>
                                </li>
                            )
                        })}
                    </ul>
                )}
            </Card>
        </Page>
    )
}
