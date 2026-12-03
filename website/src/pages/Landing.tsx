import { Link } from 'react-router-dom'
import {
    ArrowRight,
    BarChart3,
    Bell,
    Building2,
    Coins,
    Download,
    CreditCard,
    Cpu,
    GraduationCap,
    Handshake,
    LayoutDashboard,
    Leaf,
    Map,
    MapPin,
    MessageSquareWarning,
    Smartphone,
    Users,
    Wallet,
} from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { Footer } from '@/components/Footer'
import { WaitlistForm } from '@/components/WaitlistForm'
import { HeroVisual } from '@/components/HeroVisual'
import { AcademicCredit } from '@/components/AcademicCredit'
import { Seo } from '@/components/Seo'
import { Button } from '@/components/ui/Button'
import { RELEASES_PAGE, formatSize, useAppRelease } from '@/lib/app-release'
import { GithubIcon } from '@/components/GithubIcon'
import { PARTNER_CONTACT, PARTNER_EMAIL, REPO_URL } from '@/lib/contact'

const problems = [
    {
        icon: MapPin,
        title: 'No real-time tracking',
        body: 'You stand at the stop with zero idea when the next shuttle is coming. Could be 2 minutes. Could be 25.',
    },
    {
        icon: Coins,
        title: 'The change wahala',
        body: 'Driver has no change for your ₦200 or ₦500. So you “manage it” — and quietly overpay, again.',
    },
    {
        icon: Users,
        title: 'Packed before you reach',
        body: 'You walk all the way to the stop only to watch a full bus zoom past. No way to know there was no space.',
    },
]

// Real results of the project's own student survey (June 2026, 104 responses).
// Update only from the data, never by rounding up.
const surveyFindings = [
    { figure: '70%', text: 'rarely or never know when the next shuttle is coming.' },
    { figure: '81%', text: 'have been late for or missed a lecture.' },
    { figure: '89%', text: 'have overpaid because there was no change.' },
]

// Honest status per feature: "available" means you can use it today on this
// site; "in progress" means it still depends on hardware or app work. Don't
// oversell the second list.
const available = [
    {
        icon: Map,
        title: 'Live shuttle map',
        text: 'Every active shuttle on the campus map, updating in real time.',
        to: '/live',
        cta: 'Open live map',
    },
    {
        icon: Wallet,
        title: 'Transit Credit top-up',
        text: 'Add credit by username, matric number or email, no login. One credit is one boarding.',
        to: '/topup',
        cta: 'Top up now',
    },
    {
        icon: MessageSquareWarning,
        title: 'Report a problem',
        text: 'Late bus, wrong charge, packed shuttle? Tell us — a person reads it.',
        to: '/complaint',
        cta: 'Report it',
    },
]

const inProgress = [
    {
        icon: CreditCard,
        title: 'Tap to board',
        text: 'Tap your student ID or phone against the reader to board. Rolls out with the TapTrace device.',
    },
    {
        icon: Bell,
        title: 'Arrival heads-up',
        text: 'A nudge when a shuttle is a few minutes from your stop, so you leave at the right time.',
    },
    {
        icon: BarChart3,
        title: 'Ridership analytics',
        text: 'Real demand data so the school runs routes that match how students actually move.',
    },
]

// Mirrors the actual argument in Chapters 1–3 / the conference paper — no
// invented emissions numbers, just the real SDG framing.
const sdgs = [
    {
        icon: GraduationCap,
        tag: 'SDG 4 · Quality Education',
        text: 'Unreliable transport makes students late to lectures and exams. Predictable, trackable shuttles protect learning time.',
    },
    {
        icon: Building2,
        tag: 'SDG 9 · Industry & Innovation',
        text: 'MovIO lays a digital infrastructure layer — GPS, NFC boarding, a data backbone — over an analogue campus service.',
    },
    {
        icon: Leaf,
        tag: 'SDG 11 · Sustainable Cities',
        text: 'Demand-driven scheduling means fewer idle and under-filled trips — less wasted fuel per student actually moved.',
    },
]

// What an operator or institution gets. Describe only what is built and
// tested on the prototype (CLAUDE.md §5, §7, §8); nothing here is in service
// on a real vehicle yet, and the copy says so.
const operatorOffer = [
    {
        icon: Cpu,
        title: 'TapTrace, the vehicle reader',
        text: 'An NFC card reader with GPS and its own cellular link, built to work on 2G. It keeps taps and positions queued when the network drops.',
    },
    {
        icon: LayoutDashboard,
        title: 'An operations dashboard',
        text: 'Live map, trips and routes, each reader’s health with remote checks, and card linking for the transport desk.',
    },
    {
        icon: Wallet,
        title: 'Cashless fares',
        text: 'A prepaid wallet: one credit per boarding, topped up online by card or in cash at a desk. No change to give.',
    },
    {
        icon: BarChart3,
        title: 'Data to plan with',
        text: 'Trips, boardings, distance and takings by route, vehicle and day, plus a sustainability view tied to SDG 11.',
    },
]

// Measured on the prototype (CLAUDE.md §5.5). Real numbers only.
const prototypeResults = [
    { figure: '32 / 32', text: 'records delivered over MTN 2G in the end-to-end test' },
    { figure: '4 s', text: 'GPS fix after a restart (first fix in open sky: 144 s)' },
    { figure: '104', text: 'FUTA students surveyed on the problem (June 2026)' },
]

const sectionTitle = 'text-2xl font-semibold tracking-tight sm:text-3xl'

export function Landing() {
    return (
        <div className="min-h-screen">
            <Seo
                title="MovIO — Mobility Optimization Via Intelligent Operations | FUTA"
                description="Real-time vehicle tracking and tap-to-board for the FUTA campus. Watch the live campus map, get the Android app, and top up Transit Credit."
                path="/"
            />
            <Navbar />

            {/* Hero */}
            <section className="border-b border-neutral-200">
                <div className="mx-auto grid max-w-6xl items-center gap-12 px-4 py-14 sm:py-20 lg:grid-cols-[1.1fr_1fr]">
                    <div>
                        <p className="text-brand-700 text-sm font-medium">
                            Smart campus transport for FUTA
                        </p>
                        <h1 className="mt-3 max-w-xl text-4xl leading-[1.1] font-semibold tracking-tight text-balance sm:text-[52px]">
                            Stop guessing when the shuttle will show up.
                        </h1>
                        <p className="mt-5 max-w-lg text-lg leading-relaxed text-neutral-600">
                            MovIO brings real-time GPS tracking and tap-to-board to the FUTA campus
                            shuttle — so you know when your bus is coming and hop on without cash.
                        </p>
                        <div className="mt-8 flex flex-col gap-3 sm:flex-row">
                            <Link to="/live">
                                <Button size="lg" className="w-full sm:w-auto">
                                    Open the live map
                                    <ArrowRight className="h-4 w-4" />
                                </Button>
                            </Link>
                            <Link to="/download">
                                <Button size="lg" variant="outline" className="w-full sm:w-auto">
                                    <Download className="h-4 w-4" />
                                    Get the app
                                </Button>
                            </Link>
                        </div>
                        <a
                            href="#operators"
                            className="mt-5 inline-flex items-center gap-1.5 text-sm font-medium text-neutral-600 hover:text-neutral-900"
                        >
                            <Handshake className="h-4 w-4" aria-hidden="true" />
                            Run a fleet or a campus? MovIO for operators
                            <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
                        </a>
                    </div>
                    <HeroVisual />
                </div>
            </section>

            {/* Academic credit: MovIO is a university research project first */}
            <section className="border-b border-neutral-200 bg-neutral-50">
                <div className="mx-auto max-w-6xl px-4 py-8">
                    <AcademicCredit />
                </div>
            </section>

            {/* The problem */}
            <section className="mx-auto max-w-6xl px-4 py-16">
                <h2 className={sectionTitle}>We’ve all been here</h2>
                <p className="mt-3 max-w-xl text-neutral-600">
                    Real problems FUTA students face at the shuttle stop — every single day.
                </p>
                <ul className="mt-10 grid gap-8 sm:grid-cols-3">
                    {problems.map(({ icon: Icon, title, body }) => (
                        <li key={title} className="border-t border-neutral-300 pt-5">
                            <Icon className="text-brand-600 h-6 w-6" aria-hidden="true" />
                            <h3 className="mt-4 font-semibold">{title}</h3>
                            <p className="mt-2 text-[15px] leading-relaxed text-neutral-600">
                                {body}
                            </p>
                        </li>
                    ))}
                </ul>

                <div className="mt-12 rounded-2xl bg-neutral-50 p-6 sm:p-8">
                    <dl className="grid gap-6 sm:grid-cols-3">
                        {surveyFindings.map(({ figure, text }) => (
                            <div key={figure}>
                                <dt className="text-brand-700 text-4xl font-semibold">{figure}</dt>
                                <dd className="mt-1 text-[15px] text-neutral-700">{text}</dd>
                            </div>
                        ))}
                    </dl>
                    <p className="mt-6 text-xs text-neutral-500">
                        From our survey of 104 FUTA students, June 2026.
                    </p>
                </div>
            </section>

            {/* What works today, and what is coming */}
            <section className="border-y border-neutral-200 bg-neutral-50 py-16">
                <div className="mx-auto max-w-6xl px-4">
                    <h2 className={sectionTitle}>What MovIO does</h2>
                    <p className="mt-3 max-w-xl text-neutral-600">
                        One system for students and admins, built around how FUTA actually moves.
                    </p>

                    <h3 className="mt-10 flex items-center gap-2 text-base font-semibold">
                        <span className="bg-live h-2.5 w-2.5 rounded-full" aria-hidden="true" />
                        Available today
                    </h3>
                    <ul className="mt-4 grid gap-4 sm:grid-cols-3">
                        {available.map(({ icon: Icon, title, text, to, cta }) => (
                            <li key={title}>
                                <Link
                                    to={to}
                                    className="hover:border-brand-600 flex h-full flex-col rounded-2xl border border-neutral-200 bg-white p-6 transition-colors"
                                >
                                    <Icon className="text-brand-600 h-6 w-6" aria-hidden="true" />
                                    <h4 className="mt-4 font-semibold">{title}</h4>
                                    <p className="mt-2 flex-1 text-[15px] leading-relaxed text-neutral-600">
                                        {text}
                                    </p>
                                    <span className="text-brand-700 mt-4 inline-flex items-center gap-1.5 text-sm font-medium">
                                        {cta}
                                        <ArrowRight className="h-4 w-4" />
                                    </span>
                                </Link>
                            </li>
                        ))}
                    </ul>

                    <h3 className="mt-10 flex items-center gap-2 text-base font-semibold">
                        <span
                            className="border-offline h-2.5 w-2.5 rounded-full border-2 border-dashed"
                            aria-hidden="true"
                        />
                        In progress
                    </h3>
                    <ul className="mt-4 grid gap-4 sm:grid-cols-3">
                        {inProgress.map(({ icon: Icon, title, text }) => (
                            <li
                                key={title}
                                className="rounded-2xl border border-dashed border-neutral-300 p-6"
                            >
                                <Icon className="h-6 w-6 text-neutral-500" aria-hidden="true" />
                                <h4 className="mt-4 font-semibold">{title}</h4>
                                <p className="mt-2 text-[15px] leading-relaxed text-neutral-600">
                                    {text}
                                </p>
                            </li>
                        ))}
                    </ul>
                </div>
            </section>

            {/* For operators and institutions: adoption, pilots, funding */}
            <section id="operators" className="scroll-mt-20 py-16">
                <div className="mx-auto max-w-6xl px-4">
                    <p className="text-brand-700 flex items-center gap-2 text-sm font-medium">
                        <Handshake className="h-4 w-4" aria-hidden="true" />
                        For operators and institutions
                    </p>
                    <h2 className={`${sectionTitle} mt-2 max-w-2xl`}>
                        Bring tap-to-pay boarding and live tracking to your fleet
                    </h2>
                    <p className="mt-4 max-w-2xl leading-relaxed text-neutral-600">
                        MovIO was built for FUTA’s cash-only shuttles, but nothing in it is tied to
                        one campus. Universities, transport unions, shuttle and bus operators and
                        estates can run it on their own vehicles and routes. It works end to end on a
                        prototype today: a card tap on the reader, the vehicle’s position and the
                        passenger’s wallet, all in the cloud. The next step is a pilot on real
                        vehicles.
                    </p>

                    <ul className="mt-10 grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
                        {operatorOffer.map(({ icon: Icon, title, text }) => (
                            <li key={title} className="rounded-2xl border border-neutral-200 p-6">
                                <Icon className="text-brand-600 h-6 w-6" aria-hidden="true" />
                                <h3 className="mt-4 font-semibold">{title}</h3>
                                <p className="mt-2 text-[15px] leading-relaxed text-neutral-600">
                                    {text}
                                </p>
                            </li>
                        ))}
                    </ul>

                    <div className="bg-brand-50 mt-10 grid items-center gap-8 rounded-2xl p-8 sm:p-10 lg:grid-cols-[1.6fr_1fr]">
                        <div>
                            <h3 className="text-sm font-semibold text-neutral-800">
                                Measured on the prototype
                            </h3>
                            <dl className="mt-4 grid gap-5 sm:grid-cols-3">
                                {prototypeResults.map(({ figure, text }) => (
                                    <div key={text}>
                                        <dt className="text-brand-700 text-2xl font-semibold">
                                            {figure}
                                        </dt>
                                        <dd className="mt-1 text-sm text-neutral-700">{text}</dd>
                                    </div>
                                ))}
                            </dl>
                        </div>
                        <div className="lg:justify-self-end">
                            <a href={PARTNER_CONTACT}>
                                <Button size="lg" className="w-full sm:w-auto">
                                    Talk about a pilot
                                    <ArrowRight className="h-4 w-4" />
                                </Button>
                            </a>
                            <p className="mt-3 text-sm text-neutral-600">
                                Pilots, funding or running it on your routes ·{' '}
                                <span className="text-neutral-800">{PARTNER_EMAIL}</span>
                            </p>
                            <div className="mt-3 flex flex-wrap gap-x-4 gap-y-2 text-sm font-medium">
                                <Link
                                    to="/about"
                                    className="text-brand-700 underline underline-offset-2"
                                >
                                    How it was built
                                </Link>
                                <a
                                    href={REPO_URL}
                                    className="text-brand-700 inline-flex items-center gap-1.5 underline underline-offset-2"
                                >
                                    <GithubIcon className="h-3.5 w-3.5" />
                                    Source code
                                </a>
                            </div>
                        </div>
                    </div>
                </div>
            </section>

            {/* Sustainability */}
            <section className="mx-auto max-w-6xl px-4 py-16">
                <h2 className={sectionTitle}>A campus shuttle that pulls its weight</h2>
                <p className="mt-3 max-w-xl text-neutral-600">
                    MovIO isn’t only about convenience. It’s deliberately aligned with three of the
                    UN Sustainable Development Goals — and this is a design commitment, not a
                    slogan.
                </p>
                <ul className="mt-10 grid gap-8 sm:grid-cols-3">
                    {sdgs.map(({ icon: Icon, tag, text }) => (
                        <li key={tag} className="border-t border-neutral-300 pt-5">
                            <Icon className="text-brand-600 h-6 w-6" aria-hidden="true" />
                            <h3 className="mt-4 font-semibold">{tag}</h3>
                            <p className="mt-2 text-[15px] leading-relaxed text-neutral-600">
                                {text}
                            </p>
                        </li>
                    ))}
                </ul>
                <p className="mt-8 max-w-2xl text-xs leading-relaxed text-neutral-500">
                    A precise fuel-saving figure will be published once real trip and fuel-use data
                    is gathered from FUTA’s transport unit — we’d rather leave it blank than quote a
                    number we can’t stand behind.
                </p>
            </section>

            {/* The app: a download once a release exists, "on the way" until then */}
            <AppSection />

            <Footer />
        </div>
    )
}

const appBlurb =
    'The student app puts the live shuttle map, your Transit Credit wallet and your trips in one place.'

function AppSection() {
    const release = useAppRelease()
    const available = release.state === 'available'
    const details = available
        ? [release.version && `Version ${release.version}`, formatSize(release.mainBytes)]
              .filter(Boolean)
              .join(' · ')
        : ''

    return (
        <section id="waitlist" className="scroll-mt-20 border-t border-neutral-200 py-16">
            <div className="mx-auto grid max-w-6xl items-start gap-10 px-4 lg:grid-cols-2">
                <div>
                    <p className="text-brand-700 flex items-center gap-2 text-sm font-medium">
                        <Smartphone className="h-4 w-4" />
                        {available ? 'Android · free' : 'Android · on the way'}
                    </p>
                    <h2 className={`${sectionTitle} mt-2`}>
                        {available ? 'Get MovIO on your phone' : 'MovIO for your phone is on the way'}
                    </h2>
                    <p className="mt-3 max-w-md leading-relaxed text-neutral-600">
                        {appBlurb}{' '}
                        {available
                            ? 'Download it here, straight from MovIO. It isn’t on Google Play yet.'
                            : 'Join the waitlist and you’ll be the first to know the moment it’s ready to install.'}
                    </p>
                    {available ? (
                        <div className="mt-5 flex flex-wrap items-center gap-x-4 gap-y-3">
                            <a
                                href={(available && release.mainUrl) || RELEASES_PAGE}
                                data-testid="landing-download"
                            >
                                <Button size="lg">
                                    <Download className="h-4 w-4" />
                                    Download for Android
                                </Button>
                            </a>
                            <Link
                                to="/download"
                                className="text-brand-700 text-sm font-medium underline underline-offset-2"
                            >
                                How to install
                            </Link>
                            {details && <p className="w-full text-sm text-neutral-600">{details}</p>}
                        </div>
                    ) : (
                        // Not a Play Store badge: showing one for an app that isn't on
                        // Google Play would itself break Play's policy.
                        <p className="mt-5 inline-block rounded-lg border border-dashed border-neutral-300 px-4 py-2.5 text-sm text-neutral-600">
                            {release.state === 'loading' ? 'Checking for the app…' : 'Coming soon for Android'}
                        </p>
                    )}
                </div>
                <div className="rounded-2xl border border-neutral-200 p-6">
                    <WaitlistForm />
                </div>
            </div>
        </section>
    )
}
