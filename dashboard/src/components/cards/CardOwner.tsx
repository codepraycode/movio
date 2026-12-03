import type { Card } from '../../lib/api'
import { formatDateTime } from '../../lib/format'

// The owner of a linked card, shown after one tap on a unit.
export function CardOwnerDetails({ card }: { card: Card }) {
    return (
        <div className="text-sm">
            <p className="font-medium">
                {card.full_name ?? `@${card.username}`}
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
    )
}
