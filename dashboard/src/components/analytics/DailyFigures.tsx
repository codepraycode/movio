import { ChevronRight } from 'lucide-react'
import { DataTable, type Column } from '../ui/DataTable'
import { Card } from '../ui/Page'
import { formatDay } from '../../lib/format'

// The exact numbers behind the daily charts, folded away until wanted.
export function DailyFigures<T extends { day: string }>({
    rows,
    columns,
}: {
    rows: T[]
    columns: Column<T>[]
}) {
    return (
        <Card>
            <details className="group">
                <summary className="flex cursor-pointer list-none items-center gap-2 px-5 py-3.5 font-medium">
                    <ChevronRight
                        className="h-4 w-4 transition-transform group-open:rotate-90"
                        aria-hidden="true"
                    />
                    Daily figures
                </summary>
                <div className="max-h-96 overflow-auto">
                    <DataTable
                        rows={[...rows].reverse()}
                        rowKey={(r) => r.day}
                        empty="Nothing in this period."
                        columns={[{ header: 'Day', cell: (r) => formatDay(r.day) }, ...columns]}
                    />
                </div>
            </details>
        </Card>
    )
}
