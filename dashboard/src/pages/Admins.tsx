import { useState, type FormEvent } from 'react'
import { ShieldCheck, UserPlus } from 'lucide-react'
import { addAdmin, getAdmins, removeAdmin, type AdminAccount } from '../lib/api'
import { Banner } from '../components/ui/Banner'
import { Button } from '../components/ui/Button'
import { Dialog } from '../components/ui/Dialog'
import { TextField } from '../components/ui/Field'
import { Card, Page } from '../components/ui/Page'
import { LoadingRows } from '../components/ui/States'
import { StatusChip } from '../components/ui/StatusChip'
import { useResource } from '../hooks/useResource'
import { useSnackbar } from '../hooks/useSnackbar'

// Super admin only (see SuperAdminRoute; the backend checks again on every call).
export default function Admins() {
    const { data: admins, error, refresh } = useResource(getAdmins, 'Could not load the admins.')
    const showSnackbar = useSnackbar()
    const [email, setEmail] = useState('')
    const [busy, setBusy] = useState(false)
    const [removing, setRemoving] = useState<AdminAccount | null>(null)

    // Runs one change, then reloads. The backend's own message is shown if it refuses.
    async function change(action: () => Promise<string>) {
        setBusy(true)
        try {
            showSnackbar(await action())
            await refresh()
        } catch (err) {
            showSnackbar(
                err instanceof Error ? err.message : 'Could not make that change.',
                'error'
            )
        } finally {
            setBusy(false)
        }
    }

    function handleAdd(event: FormEvent) {
        event.preventDefault()
        change(async () => {
            const admin = await addAdmin(email.trim())
            setEmail('')
            return `${admin.email} is now an admin. They sign in with their app password.`
        })
    }

    function handleRemove() {
        const admin = removing
        if (!admin) return
        setRemoving(null)
        change(async () => {
            await removeAdmin(admin.user_id)
            return `${admin.email} is no longer an admin.`
        })
    }

    return (
        <Page title="Admins" description="People who can use this dashboard." narrow>
            <Card className="p-5">
                <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3">
                    <div className="min-w-64 flex-1">
                        <TextField
                            label="Add an admin by email"
                            type="email"
                            required
                            value={email}
                            onChange={(e) => setEmail(e.target.value)}
                            placeholder="name@example.com"
                        />
                    </div>
                    <Button type="submit" icon={UserPlus} loading={busy} className="mb-0.5">
                        Add admin
                    </Button>
                </form>
                <p className="text-on-surface-variant mt-2 text-xs">
                    They need a MovIO account first: ask them to sign up in the app.
                </p>
            </Card>

            {error && <Banner>{error}</Banner>}

            <Card>
                {!admins ? (
                    !error && <LoadingRows rows={2} />
                ) : (
                    <div className="overflow-x-auto">
                        <table className="data-table">
                            <thead>
                                <tr>
                                    <th>Name</th>
                                    <th>Email</th>
                                    <th>Level</th>
                                    <th>
                                        <span className="sr-only">Actions</span>
                                    </th>
                                </tr>
                            </thead>
                            <tbody>
                                {admins.map((admin) => (
                                    <tr key={admin.user_id}>
                                        <td>{admin.full_name ?? admin.username}</td>
                                        <td>{admin.email}</td>
                                        <td>
                                            {admin.is_super_admin ? (
                                                <StatusChip tone="positive" icon={ShieldCheck}>
                                                    Super admin
                                                </StatusChip>
                                            ) : (
                                                <StatusChip tone="neutral">Admin</StatusChip>
                                            )}
                                        </td>
                                        <td className="text-right">
                                            {!admin.is_super_admin && (
                                                <Button
                                                    size="sm"
                                                    variant="dangerText"
                                                    disabled={busy}
                                                    onClick={() => setRemoving(admin)}
                                                >
                                                    Remove
                                                </Button>
                                            )}
                                        </td>
                                    </tr>
                                ))}
                            </tbody>
                        </table>
                    </div>
                )}
            </Card>

            {removing && (
                <Dialog
                    title={`Remove ${removing.email} as an admin?`}
                    description="Their account stays; they lose dashboard access."
                    submitLabel="Remove admin"
                    destructive
                    onClose={() => setRemoving(null)}
                    onSubmit={handleRemove}
                />
            )}
        </Page>
    )
}
