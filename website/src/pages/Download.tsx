import { Link } from 'react-router-dom'
import { Download as DownloadIcon, ExternalLink, ShieldCheck, Smartphone } from 'lucide-react'
import { PageShell } from '@/components/PageShell'
import { Button } from '@/components/ui/Button'
import { RELEASES_PAGE, formatSize, useAppRelease } from '@/lib/app-release'

// What a student actually sees on Android when installing an app from outside
// Google Play. Wording on phones varies by brand and Android version, so the
// steps describe the screens rather than quote them exactly.
const STEPS = [
    {
        title: 'Download the app',
        body: 'Tap the button above. Your browser may ask if you want to keep the file: choose Download or Keep.',
    },
    {
        title: 'Allow your browser to install it',
        body: 'Open the downloaded file. If Android says installing unknown apps isn’t allowed, tap Settings, turn on “Allow from this source” for your browser, then go back.',
    },
    {
        title: 'Install',
        body: 'Tap Install. If Google Play Protect says it doesn’t recognise the app, tap More details, then Install anyway. It warns because MovIO isn’t on Google Play yet, not because something is wrong.',
    },
    {
        title: 'Open MovIO and sign in',
        body: 'Create an account or sign in. To update later, download the new version here and install it over the old one: you stay signed in.',
    },
]

export function Download() {
    const release = useAppRelease()
    const mainSize = release.state === 'available' ? formatSize(release.mainBytes) : null
    const universalSize =
        release.state === 'available' ? formatSize(release.universalBytes) : null
    const version = release.state === 'available' ? release.version : undefined
    // Without GitHub's answer there is no file link: the release page lists the files.
    const mainUrl = (release.state === 'available' && release.mainUrl) || RELEASES_PAGE
    const universalUrl =
        (release.state === 'available' && release.universalUrl) || RELEASES_PAGE

    return (
        <PageShell
            eyebrow="Android app"
            icon={<Smartphone />}
            title="Get MovIO on your phone"
            subtitle="Live shuttle map, your Transit Credit wallet and your trips, in one app. Free, for Android phones."
            seoTitle="Download the MovIO app — MovIO | FUTA"
            seoDescription="Download the MovIO Android app: live FUTA shuttle map, Transit Credit wallet and trip history. Free, with step-by-step install help."
            path="/download"
        >
            {release.state === 'loading' && (
                <div className="h-40 animate-pulse rounded-3xl bg-neutral-200" aria-busy="true" />
            )}

            {release.state === 'none' && (
                <div className="rounded-3xl border border-dashed border-neutral-300 bg-white p-8 text-center">
                    <h2 className="text-xl font-semibold">Not available yet</h2>
                    <p className="mx-auto mt-2 max-w-sm text-neutral-600">
                        The app isn’t ready to download yet. Join the waitlist and you’ll hear the
                        moment it is.
                    </p>
                    <Link to="/#waitlist" className="mt-5 inline-block">
                        <Button>Join the waitlist</Button>
                    </Link>
                </div>
            )}

            {release.state === 'available' && (
                <div className="space-y-8">
                    <div className="rounded-3xl border border-neutral-200 bg-white p-6 sm:p-8">
                        <a href={mainUrl} className="block" data-testid="download-main">
                            <Button size="lg" className="w-full">
                                <DownloadIcon className="h-5 w-5" />
                                Download for Android
                            </Button>
                        </a>
                        <p className="mt-3 text-center text-sm text-neutral-600">
                            {[version && `Version ${version}`, mainSize, 'Android only']
                                .filter(Boolean)
                                .join(' · ')}
                        </p>
                        <p className="mt-4 border-t border-neutral-100 pt-4 text-center text-sm text-neutral-600">
                            Older phone, or “App not installed”?{' '}
                            <a
                                href={universalUrl}
                                className="text-brand-700 font-medium underline underline-offset-2"
                                data-testid="download-universal"
                            >
                                Get the version for all phones
                            </a>
                            {universalSize && ` (${universalSize})`}
                        </p>
                    </div>

                    <section>
                        <h2 className="text-xl font-semibold">How to install</h2>
                        <ol className="mt-4 space-y-4">
                            {STEPS.map((step, i) => (
                                <li key={step.title} className="flex gap-4">
                                    <span className="bg-brand-600 flex h-8 w-8 shrink-0 items-center justify-center rounded-full text-sm font-semibold text-white">
                                        {i + 1}
                                    </span>
                                    <div>
                                        <h3 className="font-medium">{step.title}</h3>
                                        <p className="mt-1 text-sm leading-relaxed text-neutral-600">
                                            {step.body}
                                        </p>
                                    </div>
                                </li>
                            ))}
                        </ol>
                    </section>

                    <section className="rounded-2xl bg-neutral-100 p-5 text-sm leading-relaxed text-neutral-700">
                        <p className="flex items-center gap-2 font-medium text-neutral-900">
                            <ShieldCheck className="text-brand-700 h-4 w-4" />
                            Only download MovIO from this page
                        </p>
                        <p className="mt-2">
                            The file comes straight from MovIO’s official release page. Copies
                            shared on WhatsApp or other sites may have been changed. Each
                            release lists a SHA-256 checksum, if you want to check the file.{' '}
                            <a
                                href={RELEASES_PAGE}
                                target="_blank"
                                rel="noreferrer"
                                className="text-brand-700 inline-flex items-center gap-1 font-medium underline underline-offset-2"
                            >
                                Release notes
                                <ExternalLink className="h-3.5 w-3.5" />
                            </a>
                        </p>
                        <p className="mt-2">
                            On an iPhone? There’s no iPhone app yet, but the{' '}
                            <Link to="/live" className="text-brand-700 font-medium underline underline-offset-2">
                                live map
                            </Link>{' '}
                            and{' '}
                            <Link to="/topup" className="text-brand-700 font-medium underline underline-offset-2">
                                top-up
                            </Link>{' '}
                            work in your browser.
                        </p>
                    </section>
                </div>
            )}
        </PageShell>
    )
}
