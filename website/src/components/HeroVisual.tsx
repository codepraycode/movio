import { vehicleGlyph, type VehicleType } from '@/lib/vehicle-marker'
import { FRESHNESS_LABEL, type Freshness } from '@/lib/freshness'

// Positions are percentages of the drawing, on the route path below.
const VEHICLES: { type: VehicleType; state: Freshness; x: number; y: number }[] = [
    { type: 'bus', state: 'live', x: 25.6, y: 75 },
    { type: 'tricycle', state: 'delayed', x: 56.25, y: 55 },
    { type: 'cab', state: 'offline', x: 80.9, y: 28.5 },
]

const STATES: Freshness[] = ['live', 'delayed', 'offline']

/**
 * A drawing of what the live map shows. Deliberately labelled as an
 * illustration: no plate numbers, arrival times or seat counts that someone
 * could mistake for real data.
 */
export function HeroVisual() {
    return (
        <figure className="mx-auto w-full max-w-md">
            <div className="overflow-hidden rounded-2xl border border-neutral-200 bg-white">
                <div className="relative aspect-[8/5] bg-neutral-100">
                    <svg viewBox="0 0 320 200" className="absolute inset-0 h-full w-full">
                        {/* blocks and side roads */}
                        <g fill="#dfe5e2">
                            <rect x="24" y="24" width="64" height="40" rx="4" />
                            <rect x="112" y="40" width="48" height="52" rx="4" />
                            <rect x="196" y="128" width="72" height="44" rx="4" />
                            <rect x="250" y="76" width="44" height="30" rx="4" />
                        </g>
                        <g stroke="#ffffff" strokeWidth="8" fill="none">
                            <path d="M0 108H96L180 24V0" />
                            <path d="M176 200V108L240 60H320" />
                        </g>
                        {/* the route and its stops */}
                        <path
                            d="M30 168H64L100 132H160L200 88H228L288 28"
                            fill="none"
                            stroke="#0f7a52"
                            strokeWidth="3.5"
                            strokeLinecap="round"
                            strokeLinejoin="round"
                        />
                        {[
                            [30, 168],
                            [132, 132],
                            [214, 88],
                            [288, 28],
                        ].map(([x, y]) => (
                            <circle
                                key={x}
                                cx={x}
                                cy={y}
                                r="5"
                                fill="#ffffff"
                                stroke="#0f7a52"
                                strokeWidth="3"
                            />
                        ))}
                    </svg>

                    {VEHICLES.map((v) => (
                        <span
                            key={v.type}
                            aria-hidden="true"
                            className="absolute h-9 w-9 -translate-x-1/2 -translate-y-1/2"
                            style={{ left: `${v.x}%`, top: `${v.y}%` }}
                        >
                            <span className={`fleet-marker fleet-marker--${v.state}`}>
                                {v.state === 'live' && <span className="fleet-marker__ring" />}
                                <span
                                    className="fleet-marker__body"
                                    dangerouslySetInnerHTML={{ __html: vehicleGlyph(v.type) }}
                                />
                            </span>
                        </span>
                    ))}
                </div>

                <ul className="flex flex-wrap gap-x-5 gap-y-2 border-t border-neutral-200 px-5 py-3.5 text-sm text-neutral-600">
                    {STATES.map((state) => (
                        <li key={state} className="flex items-center gap-2">
                            <span className={`fleet-marker fleet-marker--${state} !h-3.5 !w-3.5`}>
                                <span className="fleet-marker__body !shadow-none" />
                            </span>
                            {FRESHNESS_LABEL[state]}
                        </li>
                    ))}
                </ul>
            </div>
            <figcaption className="mt-3 text-center text-xs text-neutral-500">
                Illustration. Open the live map for real positions.
            </figcaption>
        </figure>
    )
}
