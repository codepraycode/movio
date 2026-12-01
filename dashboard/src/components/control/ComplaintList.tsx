import { useState } from 'react'
import { Inbox } from 'lucide-react'
import type { Complaint, ComplaintStatus } from '../../lib/api'
import { ComplaintItem } from '../ComplaintItem'
import { Segmented } from '../ui/Segmented'
import { EmptyState, LoadingRows } from '../ui/States'
import { COMPLAINT_STATUS } from '../../lib/complaint'

type Filter = ComplaintStatus | 'all'

export function ComplaintList({
    complaints,
    onChanged,
    onOpenTrip,
}: {
    complaints: Complaint[] | null // about the service (no account requests)
    onChanged: () => Promise<void>
    onOpenTrip: (tripId: string) => void
}) {
    const [filter, setFilter] = useState<Filter>('open')
    const count = (f: Filter) => complaints?.filter((c) => f === 'all' || c.status === f).length
    const visible = complaints?.filter((c) => filter === 'all' || c.status === filter)

    return (
        <>
            <div className="border-outline-variant border-b px-5 py-3">
                <Segmented
                    label="Complaint status"
                    value={filter}
                    onChange={setFilter}
                    options={[
                        ...(Object.keys(COMPLAINT_STATUS) as ComplaintStatus[]).map((status) => ({
                            value: status,
                            label: COMPLAINT_STATUS[status].label,
                            count: count(status),
                        })),
                        { value: 'all' as const, label: 'All', count: count('all') },
                    ]}
                />
            </div>

            {!visible ? (
                <LoadingRows />
            ) : visible.length === 0 ? (
                <EmptyState icon={Inbox} title="Nothing here">
                    Complaints from riders and the public website appear here.
                </EmptyState>
            ) : (
                <ul className="divide-outline-variant divide-y">
                    {visible.map((c) => (
                        <ComplaintItem
                            key={c.complaint_id}
                            complaint={c}
                            onChanged={onChanged}
                            onOpenTrip={onOpenTrip}
                        />
                    ))}
                </ul>
            )}
        </>
    )
}
