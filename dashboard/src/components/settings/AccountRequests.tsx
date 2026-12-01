import { Inbox } from 'lucide-react'
import { getComplaints } from '../../lib/api'
import { ComplaintItem } from '../ComplaintItem'
import { Banner } from '../ui/Banner'
import { Section } from '../ui/Section'
import { EmptyState, LoadingRows } from '../ui/States'
import { useResource } from '../../hooks/useResource'

async function loadRequests() {
    return (await getComplaints()).filter((c) => c.category === 'account_deletion')
}

export function AccountRequests() {
    const {
        data: requests,
        error,
        refresh,
    } = useResource(loadRequests, 'Could not load the requests.')
    return (
        <Section
            title="Account deletion requests"
            description="Sent from the public website. The dashboard can't delete accounts: delete it in the database, then mark the request resolved."
            flush
        >
            {error && <Banner className="mx-5 mb-4">{error}</Banner>}
            {!requests ? (
                !error && <LoadingRows rows={2} />
            ) : requests.length === 0 ? (
                <EmptyState icon={Inbox} title="No requests" />
            ) : (
                <ul className="divide-outline-variant border-outline-variant divide-y border-t">
                    {requests.map((r) => (
                        <ComplaintItem key={r.complaint_id} complaint={r} onChanged={refresh} />
                    ))}
                </ul>
            )}
        </Section>
    )
}
