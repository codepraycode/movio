import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'
import { formatNumber } from '../../lib/format'

const GRID = '#e3e8e5'
const AXIS = '#b9c2bd'
const TICK = { fontSize: 12, fill: '#4b5951' }

const TOOLTIP = {
    borderRadius: 8,
    border: '1px solid #d7dfda',
    boxShadow: '0 6px 20px -4px rgb(15 28 22 / 0.16)',
    fontSize: 13,
}

export interface Series {
    key: string
    label: string
    color: string
}

// Columns over time (days, hours). Several series stack, with a legend; one series
// needs none, because the card's title names it. One y-axis, always.
export function Bars({
    data,
    x,
    series,
    formatX = String,
    formatValue = formatNumber,
    height = 240,
}: {
    data: object[]
    x: string // the field of each row along the x-axis
    series: Series[]
    formatX?: (value: string) => string
    formatValue?: (value: number) => string
    height?: number
}) {
    const stacked = series.length > 1
    return (
        <div>
            {stacked && (
                <ul className="text-on-surface-variant mb-2 flex gap-4 text-xs">
                    {series.map((s) => (
                        <li key={s.key} className="flex items-center gap-1.5">
                            <span
                                className="h-2.5 w-2.5 rounded-sm"
                                style={{ background: s.color }}
                                aria-hidden="true"
                            />
                            {s.label}
                        </li>
                    ))}
                </ul>
            )}
            <ResponsiveContainer width="100%" height={height}>
                <BarChart data={data} margin={{ top: 8, right: 8, bottom: 0, left: 0 }}>
                    <CartesianGrid stroke={GRID} vertical={false} />
                    <XAxis
                        dataKey={x}
                        tick={TICK}
                        stroke={AXIS}
                        tickLine={false}
                        tickFormatter={(value) => formatX(String(value))}
                        minTickGap={16}
                    />
                    <YAxis
                        tick={TICK}
                        axisLine={false}
                        tickLine={false}
                        allowDecimals={false}
                        tickFormatter={(value) => formatValue(Number(value))}
                        width="auto"
                    />
                    <Tooltip
                        contentStyle={TOOLTIP}
                        cursor={{ fill: 'rgb(20 28 24 / 0.05)' }}
                        labelFormatter={(value) => formatX(String(value))}
                        formatter={(value) => formatValue(Number(value))}
                    />
                    {series.map((s, i) => (
                        <Bar
                            key={s.key}
                            dataKey={s.key}
                            name={s.label}
                            fill={s.color}
                            stackId={stacked ? 'stack' : undefined}
                            maxBarSize={24}
                            // A white edge keeps stacked parts apart.
                            stroke={stacked ? '#ffffff' : undefined}
                            strokeWidth={stacked ? 1 : 0}
                            // Rounded at the data end, square on the baseline.
                            radius={i === series.length - 1 ? [4, 4, 0, 0] : 0}
                            isAnimationActive={false}
                        />
                    ))}
                </BarChart>
            </ResponsiveContainer>
        </div>
    )
}
