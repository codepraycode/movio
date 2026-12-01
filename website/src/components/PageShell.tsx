import type { ReactNode } from 'react'
import { Link } from 'react-router-dom'
import { ArrowLeft } from 'lucide-react'
import { Navbar } from '@/components/Navbar'
import { Footer } from '@/components/Footer'
import { Seo } from '@/components/Seo'
import { cn } from '@/lib/utils'

interface PageShellProps {
    /** Short label above the title (e.g. "Transit Credit"). */
    eyebrow: string
    icon?: ReactNode
    title: ReactNode
    subtitle?: ReactNode
    /** SEO */
    seoTitle: string
    seoDescription: string
    path: string
    /** Optional "back to …" link shown under the header. */
    back?: { to: string; label: string }
    children: ReactNode
    /** Extra classes for the header and content containers (default max-w-xl). */
    contentClassName?: string
}

/**
 * Shared shell for the interactive public pages (top-up, complaint, delete
 * account): same header band, same column width. Reuses Navbar/Footer/Seo.
 */
export function PageShell({
    eyebrow,
    icon,
    title,
    subtitle,
    seoTitle,
    seoDescription,
    path,
    back,
    children,
    contentClassName,
}: PageShellProps) {
    return (
        <div className="flex min-h-screen flex-col bg-neutral-50">
            <Seo title={seoTitle} description={seoDescription} path={path} />
            <Navbar />

            <div className="border-b border-neutral-200 bg-white">
                <div className={cn('mx-auto w-full max-w-xl px-4 py-10 sm:py-12', contentClassName)}>
                    <p className="text-brand-700 flex items-center gap-2 text-sm font-medium [&>svg]:h-4 [&>svg]:w-4">
                        {icon}
                        {eyebrow}
                    </p>
                    <h1 className="mt-2 text-3xl font-semibold tracking-tight sm:text-4xl">
                        {title}
                    </h1>
                    {subtitle && (
                        <p className="mt-3 leading-relaxed text-neutral-600">{subtitle}</p>
                    )}
                </div>
            </div>

            <main className={cn('mx-auto w-full max-w-xl flex-1 px-4 py-8 sm:py-10', contentClassName)}>
                {back && (
                    <Link
                        to={back.to}
                        className="text-brand-700 hover:text-brand-800 mb-6 inline-flex items-center gap-1.5 text-sm font-medium transition-colors"
                    >
                        <ArrowLeft className="h-4 w-4" />
                        {back.label}
                    </Link>
                )}
                {children}
            </main>

            <Footer />
        </div>
    )
}
