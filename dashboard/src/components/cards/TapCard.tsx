import { Check, Unlink } from 'lucide-react'
import type { Card, EnrolTap } from '../../lib/api'
import { useCardOwner } from '../../hooks/useCardOwner'
import { cn } from '../../lib/cn'
import { timeAgo } from '../../lib/format'
import { Button } from '../ui/Button'
import { StatusChip } from '../ui/StatusChip'
import { CardOwnerDetails } from './CardOwner'

// A card the unit has just read. One tap already says who owns it. A card with nobody
// needs `needed` separate taps before it can be linked, so a stray read never links the wrong card.
export function TapCard({
    tap,
    needed,
    canAct,
    now,
    onLink,
    onUnlink,
}: {
    tap: EnrolTap
    needed: number
    canAct: boolean
    now: number
    onLink: () => void
    onUnlink: (card: Card) => void
}) {
    const owner = useCardOwner(tap.uid, tap.linked_to)
    const seen = Math.min(tap.count, needed)
    const confirmed = tap.count >= needed
    const justNow = now - Date.parse(tap.last_at) < 4000

    return (
        <li
            className={cn(
                'bg-surface-lowest border-outline-variant rounded-2xl border p-4 transition-shadow',
                justNow && 'ring-primary ring-2'
            )}
        >
            <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1">
                <span className="font-mono text-base font-semibold break-all">{tap.uid}</span>
                <span className="text-on-surface-variant flex items-center gap-2 text-xs">
                    {justNow && <StatusChip tone="positive">Just read</StatusChip>}
                    {timeAgo(tap.last_at, now)}
                </span>
            </div>

            {tap.linked_to ? (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    {owner.data ? (
                        <CardOwnerDetails card={owner.data} />
                    ) : (
                        <span className="text-sm">
                            Owned by @{tap.linked_to}
                            {owner.error && (
                                <span className="text-on-surface-variant block text-xs">
                                    {owner.error}
                                </span>
                            )}
                        </span>
                    )}
                    {owner.data && canAct && (
                        <Button
                            size="sm"
                            variant="dangerText"
                            icon={Unlink}
                            onClick={() => onUnlink(owner.data!)}
                        >
                            Unlink
                        </Button>
                    )}
                </div>
            ) : (
                <div className="mt-3 flex flex-wrap items-center justify-between gap-3">
                    <div>
                        <StatusChip tone="neutral">Not linked to anyone</StatusChip>
                        <div className="mt-2 flex items-center gap-2">
                            <span
                                className="flex items-center gap-1"
                                role="img"
                                aria-label={`${seen} of ${needed} taps`}
                            >
                                {Array.from({ length: needed }, (_, i) => (
                                    <span
                                        key={i}
                                        className={cn(
                                            'h-2.5 w-7 rounded-full',
                                            i < tap.count ? 'bg-primary' : 'bg-surface-high'
                                        )}
                                    />
                                ))}
                            </span>
                            <span className="text-on-surface-variant text-xs">
                                {confirmed
                                    ? 'Confirmed'
                                    : `${needed - tap.count} more tap${needed - tap.count === 1 ? '' : 's'} to link`}
                            </span>
                        </div>
                    </div>
                    {confirmed && canAct && (
                        <Button size="sm" icon={Check} onClick={onLink}>
                            Link to an account
                        </Button>
                    )}
                </div>
            )}
        </li>
    )
}
