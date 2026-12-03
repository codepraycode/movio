import { cn } from '../../lib/cn'
import { signalBars } from '../fleet/health-format'

// A phone-style signal indicator: four bars that grow, the lit ones in a colour that
// says how good the signal is. Without a number (`csq` undefined) every bar is off.
export function SignalBars({ csq, size = 'sm' }: { csq: number | undefined; size?: 'sm' | 'lg' }) {
    const bars = csq === undefined ? 0 : signalBars(csq)
    const lit = bars >= 3 ? 'bg-primary' : bars === 2 ? 'bg-primary/70' : 'bg-warning'
    const width = size === 'lg' ? 9 : 3
    const base = size === 'lg' ? 14 : 4
    const step = size === 'lg' ? 9 : 3

    return (
        <span
            role="img"
            aria-label={`Signal: ${bars} of 4 bars`}
            className={cn('inline-flex items-end', size === 'lg' ? 'gap-1.5' : 'gap-0.5')}
        >
            {[1, 2, 3, 4].map((n) => (
                <span
                    key={n}
                    className={cn(
                        'rounded-[2px]',
                        csq !== undefined && n <= Math.max(bars, 0) && bars > 0
                            ? lit
                            : 'bg-outline-variant'
                    )}
                    style={{ width, height: base + n * step }}
                />
            ))}
        </span>
    )
}
