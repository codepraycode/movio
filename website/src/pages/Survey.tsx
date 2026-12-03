import { Link } from 'react-router-dom'
import { ClipboardCheck, Download, Map } from 'lucide-react'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/Button'

// The June 2026 needs-assessment survey is closed. Old links (WhatsApp groups,
// posters) still land here, so the page thanks people and shows what they said.
// Real results, 104 responses: don't round up or add figures that aren't in the data.
const RESULTS = [
    { figure: '78%', text: 'use the shuttle as their main way of getting around campus' },
    { figure: '70%', text: 'rarely or never know when the next shuttle is coming' },
    { figure: '81%', text: 'have been late for, or missed, a lecture because of transport' },
    { figure: '89%', text: 'have overpaid because the driver had no change' },
    { figure: '99%', text: 'are interested in tapping a card to board' },
]

export function Survey() {
    return (
        <PageShell
            eyebrow="Student survey"
            icon={<ClipboardCheck />}
            title="The survey has closed. Thank you!"
            subtitle="104 FUTA students answered in June 2026. Their answers shaped what MovIO is: a live shuttle map, cashless tap-to-board and a prepaid wallet."
            seoTitle="Survey results — MovIO | FUTA"
            seoDescription="The MovIO student survey has closed. What 104 FUTA students told us about the campus shuttle, and what was built from it."
            path="/survey"
        >
            <div className="space-y-8">
                <section className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8">
                    <h2 className="text-xl font-semibold">What you told us</h2>
                    <dl className="mt-5 space-y-4">
                        {RESULTS.map(({ figure, text }) => (
                            <div key={figure} className="flex items-baseline gap-4">
                                <dt className="text-brand-700 w-16 shrink-0 text-2xl font-semibold">
                                    {figure}
                                </dt>
                                <dd className="text-neutral-700">{text}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-5 text-xs text-neutral-500">
                        From 104 anonymous responses, June 2026.
                    </p>
                </section>

                <section>
                    <h2 className="text-xl font-semibold">See what it became</h2>
                    <div className="mt-4 flex flex-col gap-3 sm:flex-row">
                        <Link to="/live">
                            <Button size="lg" className="w-full sm:w-auto">
                                <Map className="h-4 w-4" />
                                Open the live map
                            </Button>
                        </Link>
                        <Link to="/download">
                            <Button size="lg" variant="outline" className="w-full sm:w-auto">
                                <Download className="h-4 w-4" />
                                Get the app
                            </Button>
                        </Link>
                    </div>
                </section>
            </div>
        </PageShell>
    )
}
