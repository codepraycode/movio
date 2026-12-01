import { pinLabel, pinRole } from '../map/route-pins'
import type { RouteStop } from '../../lib/api'
import { cn } from '../../lib/cn'

const ROLE_LABEL = { origin: 'Origin', stop: 'Stop', destination: 'Destination' }

// The route as a line: origin, stops, destination. Marks match the map pins.
export function StopLine({ stops, coordinates }: { stops: RouteStop[]; coordinates?: boolean }) {
    return (
        <ol>
            {stops.map((stop, i) => {
                const role = pinRole(i, stops.length)
                return (
                    <li key={i} className="relative flex gap-3 pb-3.5 last:pb-0">
                        {i < stops.length - 1 && (
                            <span
                                className="bg-primary/40 absolute top-6 bottom-0 left-[11px] w-0.5"
                                aria-hidden="true"
                            />
                        )}
                        <span
                            aria-hidden="true"
                            className={cn(
                                'flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[11px]',
                                role === 'origin' && 'bg-primary border-primary text-white',
                                role === 'destination' && 'bg-deep border-deep text-white',
                                role === 'stop' && 'border-primary'
                            )}
                        >
                            {pinLabel(i, stops.length)}
                        </span>
                        <span className="min-w-0">
                            <span className="block leading-6 break-words">{stop.name}</span>
                            <span className="text-on-surface-variant block text-xs">
                                {ROLE_LABEL[role]}
                                {coordinates && (
                                    <span className="font-mono">
                                        {' · '}
                                        {stop.lat.toFixed(6)}, {stop.lng.toFixed(6)}
                                    </span>
                                )}
                            </span>
                        </span>
                    </li>
                )
            })}
        </ol>
    )
}
