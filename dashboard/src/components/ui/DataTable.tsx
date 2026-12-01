import type { ReactNode } from 'react'
import { cn } from '../../lib/cn'

export interface Column<T> {
    header: string
    cell: (row: T) => ReactNode
    number?: boolean // right-aligned, monospace
}

// A plain table of figures. Exact numbers sit beside every chart.
export function DataTable<T>({
    columns,
    rows,
    rowKey,
    empty,
}: {
    columns: Column<T>[]
    rows: T[]
    rowKey: (row: T) => string
    empty: string
}) {
    if (rows.length === 0) {
        return <p className="text-on-surface-variant px-5 pb-5">{empty}</p>
    }
    return (
        <table className="data-table">
            <thead>
                <tr>
                    {columns.map((c) => (
                        <th key={c.header} className={cn(c.number && '!text-right')}>
                            {c.header}
                        </th>
                    ))}
                </tr>
            </thead>
            <tbody>
                {rows.map((row) => (
                    <tr key={rowKey(row)}>
                        {columns.map((c) => (
                            <td
                                key={c.header}
                                className={cn(
                                    c.number &&
                                        'text-right font-mono whitespace-nowrap tabular-nums'
                                )}
                            >
                                {c.cell(row)}
                            </td>
                        ))}
                    </tr>
                ))}
            </tbody>
        </table>
    )
}
