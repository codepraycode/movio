// A tiny trend line drawn with plain SVG (no chart library for a few dozen points).
// `values` are oldest first; a null is a report that did not carry the figure.
export function Sparkline({
    values,
    label,
    className = 'h-9 w-full',
}: {
    values: (number | null)[]
    label: string
    className?: string
}) {
    const points = values.flatMap((v, i) => (v === null ? [] : [{ i, v }]))
    if (points.length < 2) return null // a line needs two reports

    const lo = Math.min(...points.map((p) => p.v))
    const hi = Math.max(...points.map((p) => p.v))
    const span = hi - lo || 1 // a flat line sits in the middle
    const x = (i: number) => (values.length === 1 ? 0 : (i / (values.length - 1)) * 100)
    const y = (v: number) => (hi === lo ? 14 : 26 - ((v - lo) / span) * 24)
    const line = points.map((p) => `${x(p.i).toFixed(1)},${y(p.v).toFixed(1)}`).join(' ')
    const last = points[points.length - 1]

    return (
        <svg
            viewBox="0 0 100 28"
            preserveAspectRatio="none"
            className={className}
            role="img"
            aria-label={`${label}: ${points.length} reports, from ${lo} to ${hi}, now ${last.v}`}
        >
            <polyline
                points={line}
                fill="none"
                stroke="currentColor"
                strokeWidth="1.6"
                strokeLinejoin="round"
                strokeLinecap="round"
                vectorEffect="non-scaling-stroke"
                className="text-primary"
            />
        </svg>
    )
}
