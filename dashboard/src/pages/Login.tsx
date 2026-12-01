import { useState, type FormEvent } from 'react'
import { useNavigate } from 'react-router-dom'
import { Eye, EyeOff } from 'lucide-react'
import { useAuth } from '../hooks/useAuth'
import { apiFetch } from '../lib/api'
import type { StoredUser } from '../lib/auth'
import { LogoMark, Wordmark } from '../components/Logo'
import { RouteLine } from '../components/RouteLine'
import { Banner } from '../components/ui/Banner'
import { Button, IconButton } from '../components/ui/Button'
import { TextField } from '../components/ui/Field'

export default function Login() {
    const navigate = useNavigate()
    const { login } = useAuth()
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [showPassword, setShowPassword] = useState(false)
    const [error, setError] = useState<string | null>(null)
    const [isSubmitting, setIsSubmitting] = useState(false)

    async function handleSubmit(event: FormEvent) {
        event.preventDefault()
        setError(null)
        setIsSubmitting(true)

        try {
            const response = await apiFetch('/auth/login', {
                method: 'POST',
                skipAuth: true,
                body: JSON.stringify({ email, password }),
            })
            const result = await response.json()

            if (!response.ok || !result.success) {
                setError(result.message ?? 'Login failed')
                return
            }

            if (result.data.user.is_admin !== true) {
                setError('This dashboard is for admin accounts only.')
                return
            }

            login(result.data.token, result.data.user as StoredUser)
            navigate('/', { replace: true })
        } catch {
            setError('Could not reach the server. Is the backend running?')
        } finally {
            setIsSubmitting(false)
        }
    }

    return (
        <div className="grid min-h-dvh lg:grid-cols-[1.1fr_1fr]">
            <title>Sign in · MovIO Admin</title>

            <section className="bg-deep hidden flex-col justify-between p-12 text-white lg:flex">
                <div className="flex items-center gap-3">
                    <LogoMark className="h-10 w-10" />
                    <Wordmark onDark className="text-2xl" />
                </div>
                <RouteLine className="w-full max-w-lg self-center" />
                <div>
                    <h2 className="max-w-md text-3xl leading-tight font-semibold">
                        Campus transport, as it happens.
                    </h2>
                    <p className="mt-3 max-w-md text-white/70">
                        Live fleet map, trips and boardings, vehicles, drivers and TapTrace units.
                    </p>
                    <p className="mt-8 text-xs text-white/50">
                        Federal University of Technology, Akure
                    </p>
                </div>
            </section>

            <main className="bg-surface-lowest flex items-center justify-center px-6 py-12">
                <div className="w-full max-w-sm">
                    <div className="mb-8 flex items-center gap-2.5 lg:hidden">
                        <LogoMark className="h-9 w-9" />
                        <Wordmark className="text-xl" />
                    </div>
                    <h1 className="text-2xl font-semibold tracking-tight">Sign in</h1>
                    <p className="text-on-surface-variant mt-1">Use your MovIO admin account.</p>

                    <form onSubmit={handleSubmit} className="mt-8 space-y-4">
                        {error && <Banner>{error}</Banner>}
                        <TextField
                            label="Email"
                            type="email"
                            required
                            autoComplete="email"
                            autoFocus
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                        />
                        <div className="relative">
                            <TextField
                                label="Password"
                                type={showPassword ? 'text' : 'password'}
                                required
                                autoComplete="current-password"
                                value={password}
                                onChange={(e) => setPassword(e.target.value)}
                                className="pr-12"
                            />
                            <IconButton
                                icon={showPassword ? EyeOff : Eye}
                                label={showPassword ? 'Hide password' : 'Show password'}
                                onClick={() => setShowPassword((shown) => !shown)}
                                className="absolute right-1 bottom-1"
                            />
                        </div>
                        <Button type="submit" loading={isSubmitting} className="!mt-6 !h-11 w-full">
                            {isSubmitting ? 'Signing in…' : 'Sign in'}
                        </Button>
                    </form>
                </div>
            </main>
        </div>
    )
}
