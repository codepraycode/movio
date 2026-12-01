import { useCallback, useEffect, useState, type FormEvent } from 'react'
import { UserPlus } from 'lucide-react'
import { addAdmin, getAdmins, removeAdmin, type AdminAccount } from '../lib/api'

// Super admin only (see SuperAdminRoute; the backend checks again on every call).
export default function Admins() {
    const [admins, setAdmins] = useState<AdminAccount[] | null>(null)
    const [error, setError] = useState<string | null>(null)
    const [notice, setNotice] = useState<string | null>(null)
    const [email, setEmail] = useState('')
    const [busy, setBusy] = useState(false)

    const refresh = useCallback(async () => {
        try {
            setAdmins(await getAdmins())
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not load the admins.')
        }
    }, [])

    useEffect(() => {
        // Deferred off the effect's synchronous call stack, as in Devices.tsx.
        const timeout = setTimeout(refresh, 0)
        return () => clearTimeout(timeout)
    }, [refresh])

    // Runs one change, then reloads. The backend's own message is shown if it refuses.
    async function change(action: () => Promise<string>) {
        setBusy(true)
        setError(null)
        setNotice(null)
        try {
            setNotice(await action())
            await refresh()
        } catch (err) {
            setError(err instanceof Error ? err.message : 'Could not make that change.')
        } finally {
            setBusy(false)
        }
    }

    function handleAdd(event: FormEvent) {
        event.preventDefault()
        change(async () => {
            const admin = await addAdmin(email.trim())
            setEmail('')
            return `${admin.email} is now an admin. They can sign in here with their app password.`
        })
    }

    function handleRemove(admin: AdminAccount) {
        const confirmed = window.confirm(
            `Remove ${admin.email} as an admin? Their account stays; they lose dashboard access.`
        )
        if (confirmed) {
            change(async () => {
                await removeAdmin(admin.user_id)
                return `${admin.email} is no longer an admin.`
            })
        }
    }

    return (
        <div className="max-w-3xl">
            <h1 className="text-xl font-semibold text-ink">Admins</h1>
            <p className="text-sm text-ink/50 mt-1">People who can use this dashboard.</p>

            <form
                onSubmit={handleAdd}
                className="bg-surface border border-line rounded-xl p-5 mt-5"
            >
                <label htmlFor="admin-email" className="block text-xs font-medium text-ink/60 mb-1">
                    Add an admin by email
                </label>
                <div className="flex gap-3">
                    <input
                        id="admin-email"
                        type="email"
                        required
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="name@example.com"
                        className="flex-1 rounded-lg border border-line bg-surface px-3 py-2 text-sm text-ink outline-none focus-visible:ring-2 focus-visible:ring-brand/30 focus-visible:border-brand"
                    />
                    <button
                        type="submit"
                        disabled={busy}
                        className="flex items-center gap-1.5 text-sm font-medium bg-brand text-white rounded-lg px-4 py-2 hover:bg-brand/90 disabled:opacity-50 transition-colors focus-visible:ring-2 focus-visible:ring-brand/50 focus-visible:ring-offset-2"
                    >
                        <UserPlus className="h-4 w-4" aria-hidden="true" />
                        Add admin
                    </button>
                </div>
                <p className="text-xs text-ink/50 mt-2">
                    They need a MovIO account first: ask them to sign up in the app.
                </p>
            </form>

            {error && (
                <div
                    role="alert"
                    className="text-sm text-alert bg-alert/10 border border-alert/20 rounded-lg px-3 py-2 mt-4"
                >
                    {error}
                </div>
            )}
            {notice && (
                <div
                    role="status"
                    className="text-sm text-brand bg-brand/10 border border-brand/20 rounded-lg px-3 py-2 mt-4"
                >
                    {notice}
                </div>
            )}

            <div className="bg-surface border border-line rounded-xl overflow-x-auto mt-5">
                <table className="w-full text-sm">
                    <thead>
                        <tr className="text-left text-xs text-ink/40 border-b border-line">
                            <th className="font-medium px-4 py-2.5">Name</th>
                            <th className="font-medium px-4 py-2.5">Email</th>
                            <th className="font-medium px-4 py-2.5">Level</th>
                            <th className="font-medium px-4 py-2.5"></th>
                        </tr>
                    </thead>
                    <tbody>
                        {(admins ?? []).map((admin) => (
                            <tr key={admin.user_id} className="border-b border-line last:border-0">
                                <td className="px-4 py-3">{admin.full_name ?? admin.username}</td>
                                <td className="px-4 py-3 text-ink/60">{admin.email}</td>
                                <td className="px-4 py-3">
                                    <span
                                        className={`inline-flex items-center rounded-full px-2.5 py-1 text-xs font-medium ${
                                            admin.is_super_admin
                                                ? 'text-brand bg-brand/10'
                                                : 'text-ink/60 bg-ink/5'
                                        }`}
                                    >
                                        {admin.is_super_admin ? 'Super admin' : 'Admin'}
                                    </span>
                                </td>
                                <td className="px-4 py-3 text-right">
                                    {!admin.is_super_admin && (
                                        <button
                                            onClick={() => handleRemove(admin)}
                                            disabled={busy}
                                            className="text-sm font-medium text-ink/60 hover:text-alert disabled:opacity-50 transition-colors rounded px-1.5 py-1 outline-none focus-visible:ring-2 focus-visible:ring-alert/40"
                                        >
                                            Remove
                                        </button>
                                    )}
                                </td>
                            </tr>
                        ))}
                    </tbody>
                </table>
            </div>
        </div>
    )
}
