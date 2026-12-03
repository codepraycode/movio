import type { Card } from '../../lib/api'
import { formatDateTime } from '../../lib/format'
import { initialsOf } from '../layout/initials'

// Who a card belongs to: initials, name, username, and when and by whom it was linked.
export function CardOwnerDetails({ card }: { card: Card }) {
    const name = card.full_name ?? `@${card.username}`
    return (
        <div className="flex min-w-0 items-center gap-3">
            <span
                className="bg-primary-container text-on-primary-container grid h-10 w-10 shrink-0 place-items-center rounded-full text-sm font-semibold uppercase"
                aria-hidden="true"
            >
                {initialsOf(card.full_name ?? card.username)}
            </span>
            <div className="min-w-0 text-sm">
                <p className="truncate font-medium">
                    {name}
                    {card.full_name && (
                        <span className="text-on-surface-variant ml-1.5 font-normal">
                            @{card.username}
                        </span>
                    )}
                </p>
                <p className="text-on-surface-variant text-xs">
                    Linked {formatDateTime(card.registered_at)}
                    {card.linked_by_username && ` by @${card.linked_by_username}`}
                </p>
            </div>
        </div>
    )
}
