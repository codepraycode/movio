import { useState } from 'react'
import { Link, NavLink } from 'react-router-dom'
import { Menu, X } from 'lucide-react'
import { Logo } from '@/components/Logo'
import { GithubIcon } from '@/components/GithubIcon'
import { REPO_URL } from '@/lib/contact'
import { cn } from '@/lib/utils'

const links = [
    { to: '/', label: 'Home', end: true },
    { to: '/live', label: 'Live map' },
    { to: '/topup', label: 'Top up' },
    { to: '/complaint', label: 'Report a problem' },
    { to: '/about', label: 'About' },
]

const linkClass = ({ isActive }: { isActive: boolean }) =>
    cn(
        'rounded-full px-4 py-2 text-sm font-medium transition-colors',
        isActive ? 'bg-brand-100 text-brand-900' : 'text-neutral-600 hover:bg-neutral-100',
    )

export function Navbar() {
    const [open, setOpen] = useState(false)
    const close = () => setOpen(false)

    return (
        <header className="sticky top-0 z-40 border-b border-neutral-200 bg-white">
            <div className="mx-auto flex h-16 max-w-6xl items-center justify-between gap-4 px-4">
                <Link to="/" onClick={close} aria-label="MovIO home">
                    <Logo />
                </Link>

                <nav className="hidden items-center gap-1 md:flex">
                    {links.map((l) => (
                        <NavLink key={l.to} to={l.to} end={l.end} className={linkClass}>
                            {l.label}
                        </NavLink>
                    ))}
                </nav>

                <div className="flex items-center gap-2">
                    <a
                        href={REPO_URL}
                        target="_blank"
                        rel="noreferrer"
                        aria-label="MovIO on GitHub"
                        title="MovIO on GitHub"
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-600 transition-colors hover:bg-neutral-100 hover:text-neutral-900"
                    >
                        <GithubIcon className="h-5 w-5" />
                    </a>
                    <Link
                        to="/download"
                        className="bg-brand-600 hover:bg-brand-700 hidden h-10 items-center rounded-full px-5 text-sm font-medium text-white transition-colors sm:inline-flex"
                    >
                        Get the app
                    </Link>
                    <button
                        aria-label={open ? 'Close menu' : 'Open menu'}
                        aria-expanded={open}
                        onClick={() => setOpen((o) => !o)}
                        className="inline-flex h-10 w-10 items-center justify-center rounded-full text-neutral-700 transition-colors hover:bg-neutral-100 md:hidden"
                    >
                        {open ? <X className="h-5 w-5" /> : <Menu className="h-5 w-5" />}
                    </button>
                </div>
            </div>

            {open && (
                <div className="border-t border-neutral-200 bg-white md:hidden">
                    <nav className="mx-auto flex max-w-6xl flex-col gap-1 px-4 py-3">
                        {links.map((l) => (
                            <NavLink
                                key={l.to}
                                to={l.to}
                                end={l.end}
                                onClick={close}
                                className={linkClass}
                            >
                                {l.label}
                            </NavLink>
                        ))}
                        <Link
                            to="/download"
                            onClick={close}
                            className="bg-brand-600 mt-2 rounded-full px-4 py-2.5 text-center text-sm font-medium text-white"
                        >
                            Get the app
                        </Link>
                    </nav>
                </div>
            )}
        </header>
    )
}
