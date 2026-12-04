import { useState } from 'react'
import { BookOpen, Check, Copy, ExternalLink, GraduationCap } from 'lucide-react'
import { PageShell } from '@/components/PageShell'
import { GithubIcon } from '@/components/GithubIcon'
import { AcademicCredit } from '@/components/AcademicCredit'
import { useToast } from '@/components/ui/toast'
import {
    AUTHOR_BIBTEX,
    AUTHOR_CITE,
    AUTHOR_HANDLE,
    AUTHOR_NAME,
    AUTHOR_SITE,
    INSTITUTION,
    PARTNER_CONTACT,
    REPO_URL,
    SUPERVISOR,
    SUPERVISOR_BIBTEX,
    SUPERVISOR_CITE,
    SUPERVISOR_LINKS,
} from '@/lib/contact'

// Everything on this page is a fact from the project record: the survey data,
// what was built, and figures measured on the prototype. Don't add numbers,
// dates or publications that haven't happened.

const TITLE = 'MovIO: Mobility Optimization Via Intelligent Operations'
const YEAR = 2026

const METHOD = [
    {
        title: 'Student survey',
        text: '104 FUTA students, June 2026, an anonymous web questionnaire across all levels.',
    },
    {
        title: 'Driver interview',
        text: 'How the shuttle runs today: cash fares, no change, buses that leave only when full.',
    },
    {
        title: 'Student Union Government',
        text: 'A meeting with the SUG, which confirmed no digital system had been tried and supported a pilot.',
    },
]

const FINDINGS = [
    { figure: '78%', text: 'use the shuttle as their main way of getting around' },
    { figure: '70%', text: 'rarely or never know when the next shuttle is coming' },
    { figure: '81%', text: 'have been late for, or missed, a lecture because of transport' },
    { figure: '89%', text: 'have overpaid because the driver had no change' },
]

const BUILT = [
    {
        title: 'TapTrace reader',
        text: 'An ESP32 vehicle unit with an NFC card reader, GPS and a cellular modem, sending every tap and position over MQTT.',
    },
    {
        title: 'Cloud backend',
        text: 'Node.js and PostgreSQL: accounts, a prepaid Transit Credit wallet, boarding rules and live updates.',
    },
    {
        title: 'Operations dashboard',
        text: 'Live map, trips, routes, fleet health, card linking, remote diagnostics and analytics.',
    },
    {
        title: 'Student app and website',
        text: 'A live shuttle map, the wallet and trip history, and online top-up.',
    },
]

const MEASURED = [
    { figure: '144 s', text: 'GPS first fix in the open (4 s on a warm restart), HDOP 0.9' },
    { figure: '32 / 32', text: 'records delivered from the reader over MTN 2G, each about 1 s after it was made' },
    { figure: '~59 / s', text: 'card checks by the reader, after fixing a 1 s I2C timeout' },
]

const SDGS = [
    { tag: 'SDG 4', text: 'Quality Education: protecting learning time from unreliable transport.' },
    { tag: 'SDG 9', text: 'Industry, Innovation and Infrastructure: a digital layer over an analogue service.' },
    { tag: 'SDG 11', text: 'Sustainable Cities and Communities: data for fuller, fewer wasted trips.' },
]

// APA style: the student first, then the supervisor, before the title.
const CITATION_TEXT = `${AUTHOR_CITE}, & ${SUPERVISOR_CITE} (${YEAR}). ${TITLE} [Computer software]. ${INSTITUTION}. ${REPO_URL}`

const BIBTEX = `@software{movio${YEAR},
  author       = {${AUTHOR_BIBTEX} and ${SUPERVISOR_BIBTEX}},
  title        = {${TITLE}},
  year         = {${YEAR}},
  organization = {${INSTITUTION}},
  url          = {${REPO_URL}}
}`

function CopyBlock({ label, text }: { label: string; text: string }) {
    const { toast } = useToast()
    const [copied, setCopied] = useState(false)

    async function copy() {
        try {
            await navigator.clipboard.writeText(text)
            setCopied(true)
            setTimeout(() => setCopied(false), 2000)
        } catch {
            toast({ variant: 'error', title: 'Could not copy. Select the text instead.' })
        }
    }

    return (
        <div className="rounded-2xl border border-neutral-200 bg-white">
            <div className="flex items-center justify-between border-b border-neutral-100 px-4 py-2">
                <span className="text-sm font-medium text-neutral-700">{label}</span>
                <button
                    onClick={copy}
                    className="text-brand-700 hover:bg-brand-50 inline-flex h-8 items-center gap-1.5 rounded-full px-3 text-sm font-medium transition-colors"
                >
                    {copied ? <Check className="h-4 w-4" /> : <Copy className="h-4 w-4" />}
                    {copied ? 'Copied' : 'Copy'}
                </button>
            </div>
            <pre className="overflow-x-auto px-4 py-3 font-mono text-[13px] leading-relaxed whitespace-pre-wrap text-neutral-800">
                {text}
            </pre>
        </div>
    )
}

const h2 = 'text-xl font-semibold tracking-tight'

export function About() {
    return (
        <PageShell
            eyebrow="The project"
            icon={<GraduationCap />}
            title="About MovIO"
            subtitle={`MovIO began as a final-year Software Engineering project at the ${INSTITUTION}, supervised by ${SUPERVISOR}. It has been defended, and it is now being taken from a working prototype towards a pilot on FUTA's shuttles.`}
            seoTitle="About the project — MovIO | FUTA"
            seoDescription={`MovIO: smart campus transport for FUTA. A final-year Software Engineering project supervised by ${SUPERVISOR}: the research behind it, what was built, measured results and how to cite it.`}
            path="/about"
            contentClassName="max-w-3xl"
        >
            <div className="space-y-12">
                <AcademicCredit showLink={false} />

                <section>
                    <h2 className={h2}>The problem</h2>
                    <p className="mt-3 leading-relaxed text-neutral-700">
                        FUTA has about 31,000 students and a 65-vehicle fleet of buses, cabs and
                        keke. The service runs on cash, with a flat fare, no receipts, no tracking
                        and no ridership data. No digital transport system had ever been tried.
                    </p>
                </section>

                <section>
                    <h2 className={h2}>How the requirements were found</h2>
                    <ul className="mt-4 grid gap-4 sm:grid-cols-3">
                        {METHOD.map(({ title, text }) => (
                            <li key={title} className="rounded-2xl border border-neutral-200 bg-white p-5">
                                <h3 className="font-medium">{title}</h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{text}</p>
                            </li>
                        ))}
                    </ul>
                    <dl className="mt-6 grid gap-5 rounded-2xl bg-neutral-100 p-6 sm:grid-cols-4">
                        {FINDINGS.map(({ figure, text }) => (
                            <div key={figure}>
                                <dt className="text-brand-700 text-3xl font-semibold">{figure}</dt>
                                <dd className="mt-1 text-sm text-neutral-700">{text}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-3 text-sm text-neutral-600">
                        Only 39% of respondents could confirm their phone has NFC, so MovIO uses a
                        physical card as the main way to board.
                    </p>
                </section>

                <section>
                    <h2 className={h2}>What was built</h2>
                    <ul className="mt-4 grid gap-4 sm:grid-cols-2">
                        {BUILT.map(({ title, text }) => (
                            <li key={title} className="rounded-2xl border border-neutral-200 bg-white p-5">
                                <h3 className="font-medium">{title}</h3>
                                <p className="mt-1.5 text-sm leading-relaxed text-neutral-600">{text}</p>
                            </li>
                        ))}
                    </ul>
                </section>

                <section>
                    <h2 className={h2}>Measured on the prototype</h2>
                    <dl className="mt-4 space-y-4">
                        {MEASURED.map(({ figure, text }) => (
                            <div key={figure} className="flex items-baseline gap-4">
                                <dt className="text-brand-700 w-24 shrink-0 text-xl font-semibold">
                                    {figure}
                                </dt>
                                <dd className="text-neutral-700">{text}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-4 text-sm text-neutral-600">
                        Tap-to-result time, data use and uptime are being measured next.
                    </p>
                </section>

                <section>
                    <h2 className={h2}>Sustainable Development Goals</h2>
                    <ul className="mt-4 space-y-3">
                        {SDGS.map(({ tag, text }) => (
                            <li key={tag} className="flex gap-3">
                                <span className="bg-brand-100 text-brand-900 h-fit shrink-0 rounded-full px-3 py-0.5 text-sm font-medium">
                                    {tag}
                                </span>
                                <span className="text-neutral-700">{text}</span>
                            </li>
                        ))}
                    </ul>
                </section>

                <section>
                    <h2 className={h2}>People</h2>
                    <dl className="mt-4 grid gap-4 sm:grid-cols-2">
                        <div className="rounded-2xl border border-neutral-200 bg-white p-5">
                            <dt className="text-sm text-neutral-500">Designed and built by</dt>
                            <dd className="mt-1 font-medium">
                                <a
                                    href={AUTHOR_SITE}
                                    target="_blank"
                                    rel="noreferrer"
                                    className="text-brand-700 inline-flex items-center gap-1 underline underline-offset-2"
                                >
                                    {AUTHOR_NAME}
                                    <ExternalLink className="h-3.5 w-3.5" />
                                </a>
                            </dd>
                            <dd className="text-sm text-neutral-600">
                                {AUTHOR_HANDLE} · Software Engineering, FUTA
                            </dd>
                        </div>
                        <div className="rounded-2xl border border-neutral-200 bg-white p-5">
                            <dt className="text-sm text-neutral-500">Project supervisor</dt>
                            <dd className="mt-1 font-medium">{SUPERVISOR}</dd>
                            <dd className="text-sm text-neutral-600">{INSTITUTION}</dd>
                            <dd className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-sm">
                                {SUPERVISOR_LINKS.map((link) => (
                                    <a
                                        key={link.href}
                                        href={link.href}
                                        target="_blank"
                                        rel="noreferrer"
                                        className="text-brand-700 inline-flex items-center gap-1 underline underline-offset-2"
                                    >
                                        {link.label}
                                        <ExternalLink className="h-3.5 w-3.5" />
                                    </a>
                                ))}
                            </dd>
                        </div>
                    </dl>
                    <p className="mt-4 text-sm text-neutral-600">
                        With thanks to the FUTA students who answered the survey, the shuttle
                        driver who gave an interview, and the Student Union Government.
                    </p>
                </section>

                <section>
                    <h2 className={`${h2} flex items-center gap-2`}>
                        <BookOpen className="text-brand-700 h-5 w-5" />
                        Cite this project
                    </h2>
                    <p className="mt-2 text-sm text-neutral-600">
                        Referring to MovIO in a paper, report or thesis? Please cite it as:
                    </p>
                    <div className="mt-4 space-y-4">
                        <CopyBlock label="Citation" text={CITATION_TEXT} />
                        <CopyBlock label="BibTeX" text={BIBTEX} />
                    </div>
                    <a
                        href={REPO_URL}
                        target="_blank"
                        rel="noreferrer"
                        className="text-brand-700 mt-5 inline-flex items-center gap-2 text-sm font-medium underline underline-offset-2"
                    >
                        <GithubIcon className="h-4 w-4" />
                        Source code on GitHub
                    </a>
                </section>

                <p className="text-sm text-neutral-600">
                    Want to run a pilot or support the project?{' '}
                    <a
                        href={PARTNER_CONTACT}
                        className="text-brand-700 font-medium underline underline-offset-2"
                    >
                        Get in touch
                    </a>
                    .
                </p>
            </div>
        </PageShell>
    )
}
