import { formatDateTime, timeAgo } from '../../lib/format'

export function LastSeen({ at }: { at: string | null }) {
    if (!at) return 'never'
    return <span title={formatDateTime(at)}>{timeAgo(at)}</span>
}
