import { Link } from 'react-router-dom'
import { ArrowRight, GraduationCap } from 'lucide-react'
import { AUTHOR_NAME, INSTITUTION, SUPERVISOR } from '@/lib/contact'
import { cn } from '@/lib/utils'

/**
 * The project's academic credit: where it comes from and who supervised it.
 * MovIO is an academic artifact first, so this is shown prominently (landing
 * page, About page), not only in the footer. Names live in lib/contact.ts.
 */
export function AcademicCredit({ showLink = true, className }: { showLink?: boolean; className?: string }) {
    return (
        <div
            className={cn(
                'border-brand-600 flex flex-col gap-4 rounded-2xl border-l-4 bg-white p-5 shadow-sm ring-1 ring-neutral-200 sm:flex-row sm:items-center sm:p-6',
                className,
            )}
        >
            <span className="bg-brand-50 text-brand-700 flex h-12 w-12 shrink-0 items-center justify-center rounded-full">
                <GraduationCap className="h-6 w-6" aria-hidden="true" />
            </span>
            <div className="min-w-0 flex-1">
                <p className="text-xs font-medium tracking-wide text-neutral-500 uppercase">
                    A research project of the {INSTITUTION}
                </p>
                <p className="mt-1 text-lg leading-snug text-neutral-900">
                    Supervised by <strong className="font-semibold">{SUPERVISOR}</strong>
                </p>
                <p className="mt-0.5 text-sm text-neutral-600">
                    Designed and built by {AUTHOR_NAME} · Software Engineering, FUTA
                </p>
            </div>
            {showLink && (
                <Link
                    to="/about"
                    className="text-brand-700 inline-flex shrink-0 items-center gap-1.5 text-sm font-medium underline-offset-2 hover:underline"
                >
                    About the project and how to cite it
                    <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
            )}
        </div>
    )
}
