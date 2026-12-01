// The brand's graphic motif: a route with its stops. Decorative only.
export function RouteLine({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 400 220" fill="none" className={className} aria-hidden="true">
            <path
                d="M20 200 H110 L170 140 H250 V90 L300 40 H380"
                stroke="#6ee7b7"
                strokeOpacity="0.45"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
            />
            {[
                [20, 200],
                [170, 140],
                [250, 90],
                [380, 40],
            ].map(([x, y]) => (
                <circle
                    key={x}
                    cx={x}
                    cy={y}
                    r="7"
                    fill="#0b3326"
                    stroke="#6ee7b7"
                    strokeWidth="3"
                />
            ))}
        </svg>
    )
}
