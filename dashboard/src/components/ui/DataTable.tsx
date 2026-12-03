import type { ReactNode } from 'react'
import { useIsSmUp } from '../../hooks/useMediaQuery'
import { cn } from '../../lib/cn'

export interface Column<T> {
    header: string
    cell: (row: T) => ReactNode
    number?: boolean // right-aligned, monospace
}

// A column with a blank header holds the row's buttons (Edit, Remove...).
const isActions = <T,>(c: Column<T>) => c.header.trim() === ''

// A plain table of figures. Exact numbers sit beside every chart.
// On a phone a row becomes a small card instead: nothing is cut off, and nothing
// needs a sideways swipe.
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
    const wide = useIsSmUp()

    if (rows.length === 0) {
        return <p className="text-on-surface-variant px-5 pb-5">{empty}</p>
    }

    if (!wide) {
        const [title, ...rest] = columns.filter((c) => !isActions(c))
        const actions = columns.find(isActions)
        // A row of only numbers (a day's figures) reads best in one line of three.
        const figures = rest.length === 3 && rest.every((c) => c.number)
        return (
            <ul className="divide-outline-variant divide-y">
                {rows.map((row) => (
                    <li key={rowKey(row)} className="px-4 py-3.5">
                        <div className="font-medium break-words">{title.cell(row)}</div>
                        {rest.length > 0 && (
                            <dl
                                className={cn(
                                    'mt-2 grid gap-x-4 gap-y-2.5',
                                    figures ? 'grid-cols-3' : 'grid-cols-2'
                                )}
                            >
                                {rest.map((c) => (
                                    <div key={c.header} className="min-w-0">
                                        <dt className="text-on-surface-variant text-xs">
                                            {c.header}
                                        </dt>
                                        <dd
                                            className={cn(
                                                'mt-0.5 break-words',
                                                c.number && 'font-mono tabular-nums'
                                            )}
                                        >
                                            {c.cell(row)}
                                        </dd>
                                    </div>
                                ))}
                            </dl>
                        )}
                        {actions && <div className="mt-2 -mr-2">{actions.cell(row)}</div>}
                    </li>
                ))}
            </ul>
        )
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
