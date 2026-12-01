import { Bar, BarChart, CartesianGrid, ResponsiveContainer, Tooltip, XAxis, YAxis } from 'recharts'

// One series, so one colour and no legend (the card title names it).
const BAR = '#0f7a52'
const GRID = '#e3e8e5'
const AXIS = '#b9c2bd'
const TICK = { fontSize: 12, fill: '#4b5951' }

const TOOLTIP = {
    borderRadius: 8,
    border: '1px solid #d7dfda',
    boxShadow: '0 6px 20px -4px rgb(15 28 22 / 0.16)',
    fontSize: 13,
}

export interface ChartRow {
    name: string
    boardings: number
}

// Days read left to right as columns; routes and vehicles are ranked bars, which
// leaves room for long names.
export function RidershipChart({ rows, byDay }: { rows: ChartRow[]; byDay: boolean }) {
    const height = byDay ? 300 : Math.max(200, rows.length * 40 + 48)

    return (
        <ResponsiveContainer width="100%" height={height}>
            <BarChart
                data={rows}
                layout={byDay ? 'horizontal' : 'vertical'}
                margin={{ top: 8, right: 16, bottom: 0, left: 0 }}
            >
                <CartesianGrid stroke={GRID} vertical={!byDay} horizontal={byDay} />
                {byDay ? (
                    <>
                        <XAxis dataKey="name" tick={TICK} stroke={AXIS} tickLine={false} />
                        <YAxis
                            tick={TICK}
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                            width={40}
                        />
                    </>
                ) : (
                    <>
                        <XAxis
                            type="number"
                            tick={TICK}
                            axisLine={false}
                            tickLine={false}
                            allowDecimals={false}
                        />
                        <YAxis
                            type="category"
                            dataKey="name"
                            tick={TICK}
                            stroke={AXIS}
                            tickLine={false}
                            width={140}
                        />
                    </>
                )}
                <Tooltip contentStyle={TOOLTIP} cursor={{ fill: 'rgb(20 28 24 / 0.05)' }} />
                <Bar
                    dataKey="boardings"
                    name="Boardings"
                    fill={BAR}
                    maxBarSize={24}
                    // Rounded at the data end, square on the baseline.
                    radius={byDay ? [4, 4, 0, 0] : [0, 4, 4, 0]}
                />
            </BarChart>
        </ResponsiveContainer>
    )
}
