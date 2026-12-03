import { useState } from 'react'
import { Link } from 'react-router-dom'
import { Check, Link2 } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { GithubIcon } from '@/components/GithubIcon'
import { AUTHOR_NAME, AUTHOR_SITE, REPO_URL, SUPERVISOR } from '@/lib/contact'
import { useToast } from '@/components/ui/toast'

const explore = [
    { to: '/download', label: 'Get the Android app' },
    { to: '/live', label: 'Live campus map' },
    { to: '/topup', label: 'Top up Transit Credit' },
    { to: '/complaint', label: 'Report a problem' },
    { to: '/about', label: 'About the project' },
    { to: '/#waitlist', label: 'Join the waitlist' },
]

const legal = [
    { to: '/privacy', label: 'Privacy' },
    { to: '/terms', label: 'Terms' },
    { to: '/delete-account', label: 'Delete account' },
]

/** Site footer: where to go next, the survey, and who built it. */
export function Footer() {
    const { toast } = useToast()
    const [copied, setCopied] = useState(false)
    const year = new Date().getFullYear()
    const shareUrl = typeof window !== 'undefined' ? window.location.origin : 'https://movio.app'

    async function copyLink() {
        try {
            await navigator.clipboard.writeText(shareUrl)
            setCopied(true)
            toast({ variant: 'success', title: 'Link copied — send it to a course mate' })
            setTimeout(() => setCopied(false), 2000)
        } catch {
            toast({ variant: 'error', title: 'Could not copy the link' })
        }
    }

    return (
        <footer className="bg-deep text-white/70">
            <div className="mx-auto max-w-6xl px-4">
                <div className="grid gap-10 py-14 text-sm sm:grid-cols-2 lg:grid-cols-[1.4fr_1fr_1.4fr]">
                    <div className="space-y-4">
                        <Logo onDark />
                        <p className="max-w-xs leading-relaxed">
                            A smart campus shuttle for FUTA — live GPS tracking and tap-to-board, so
                            you always know when your bus is coming.
                        </p>
                        <p className="text-white/50">School of Computing · FUTA, Akure</p>
                    </div>

                    <nav aria-label="Explore">
                        <h2 className="mb-3 font-medium text-white">Explore</h2>
                        <ul className="space-y-2.5">
                            {explore.map((l) => (
                                <li key={l.to}>
                                    <Link to={l.to} className="hover:text-white">
                                        {l.label}
                                    </Link>
                                </li>
                            ))}
                        </ul>
                    </nav>

                    <div>
                        <h2 className="mb-3 font-medium text-white">Get MovIO</h2>
                        <p className="max-w-sm leading-relaxed">
                            The live map works in any browser, and the app is free for Android. Know
                            a course mate who waits at the stop? Send them the link.
                        </p>
                        <div className="mt-4 flex flex-wrap gap-2">
                            <Link
                                to="/download"
                                className="text-deep hover:bg-brand-100 inline-flex h-10 items-center rounded-full bg-white px-5 font-medium transition-colors"
                            >
                                Get the app
                            </Link>
                            <button
                                onClick={copyLink}
                                className="inline-flex h-10 items-center gap-2 rounded-full border border-white/25 px-5 font-medium text-white transition-colors hover:bg-white/10"
                            >
                                {copied ? (
                                    <Check className="h-4 w-4" />
                                ) : (
                                    <Link2 className="h-4 w-4" />
                                )}
                                {copied ? 'Link copied' : 'Copy link to share'}
                            </button>
                        </div>
                    </div>
                </div>

                <div className="flex flex-col gap-3 border-t border-white/15 py-6 text-xs sm:flex-row sm:items-center sm:justify-between">
                    <p>
                        © {year} MovIO · Started as a final-year project at FUTA, supervised by{' '}
                        <Link to="/about" className="hover:text-white">
                            {SUPERVISOR}
                        </Link>{' '}
                        · Designed and
                        built by{' '}
                        <a
                            href={AUTHOR_SITE}
                            target="_blank"
                            rel="noreferrer"
                            className="text-white underline underline-offset-4"
                        >
                            {AUTHOR_NAME}
                        </a>
                    </p>
                    <div className="flex flex-wrap items-center gap-4">
                        <nav aria-label="Legal" className="flex flex-wrap gap-4">
                            {legal.map((l) => (
                                <Link key={l.to} to={l.to} className="hover:text-white">
                                    {l.label}
                                </Link>
                            ))}
                        </nav>
                        <a
                            href={REPO_URL}
                            target="_blank"
                            rel="noreferrer"
                            aria-label="MovIO on GitHub"
                            title="MovIO on GitHub"
                            className="inline-flex h-8 w-8 items-center justify-center rounded-full transition-colors hover:bg-white/10 hover:text-white"
                        >
                            <GithubIcon className="h-4 w-4" />
                        </a>
                    </div>
                </div>
            </div>
        </footer>
    )
}
