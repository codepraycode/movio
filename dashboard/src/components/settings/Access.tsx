import { useCallback, useState, type FormEvent } from 'react'
import { ShieldCheck, UserPlus } from 'lucide-react'
import {
    addAdmin,
    getAdmins,
    getUsers,
    removeAdmin,
    setUserRole,
    type AdminAccount,
    type UserRole,
    type UserSummary,
} from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { DataTable } from '../ui/DataTable'
import { Dialog } from '../ui/Dialog'
import { SearchField, TextField } from '../ui/Field'
import { Section } from '../ui/Section'
import { StatusChip } from '../ui/StatusChip'
import { useAuth } from '../../hooks/useAuth'
import { useResource } from '../../hooks/useResource'
import { useSnackbar } from '../../hooks/useSnackbar'

const ROLE_LABEL: Record<UserRole, string> = {
    user: 'Rider',
    driver: 'Driver',
    transport_personnel: 'Transport desk',
}

// Who can do what: dashboard admins, and the roles in the transport service.
export function Access() {
    const { user } = useAuth()
    if (!user?.is_super_admin) {
        return (
            <>
                <Banner tone="info">Only the super admin can give or remove access.</Banner>
                <Roles canEdit={false} />
            </>
        )
    }
    return (
        <>
            <Admins />
            <Roles canEdit />
        </>
    )
}

function Admins() {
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

    return (
        <Section
            title="Dashboard admins"
            description="People who can use this dashboard. They need a MovIO account first."
            flush
        >
            <form onSubmit={handleAdd} className="flex flex-wrap items-end gap-3 px-5 pb-4">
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
            {error && <Banner className="mx-5 mb-4">{error}</Banner>}
            <DataTable
                rows={admins ?? []}
                rowKey={(a) => a.user_id}
                empty={admins ? 'No admins.' : 'Loading…'}
                columns={[
                    { header: 'Name', cell: (a) => a.full_name ?? a.username },
                    { header: 'Email', cell: (a) => a.email },
                    {
                        header: 'Level',
                        cell: (a) =>
                            a.is_super_admin ? (
                                <StatusChip tone="positive" icon={ShieldCheck}>
                                    Super admin
                                </StatusChip>
                            ) : (
                                <StatusChip tone="neutral">Admin</StatusChip>
                            ),
                    },
                    {
                        header: '',
                        cell: (a) =>
                            !a.is_super_admin && (
                                <span className="flex justify-end">
                                    <Button
                                        size="sm"
                                        variant="dangerText"
                                        disabled={busy}
                                        onClick={() => setRemoving(a)}
                                    >
                                        Remove
                                    </Button>
                                </span>
                            ),
                    },
                ]}
            />
            {removing && (
                <Dialog
                    title={`Remove ${removing.email} as an admin?`}
                    description="Their account stays; they lose dashboard access."
                    submitLabel="Remove admin"
                    destructive
                    onClose={() => setRemoving(null)}
                    onSubmit={() => {
                        const admin = removing
                        setRemoving(null)
                        change(async () => {
                            await removeAdmin(admin.user_id)
                            return `${admin.email} is no longer an admin.`
                        })
                    }}
                />
            )}
        </Section>
    )
}

// Drivers and desk staff. A search finds any account, to give it a role.
function Roles({ canEdit }: { canEdit: boolean }) {
    const [search, setSearch] = useState('')
    const wanted = search.trim()
    const load = useCallback(async () => {
        if (wanted.length >= 2) return getUsers({ search: wanted })
        const [drivers, desk] = await Promise.all([
            getUsers({ role: 'driver' }),
            getUsers({ role: 'transport_personnel' }),
        ])
        return [...drivers, ...desk]
    }, [wanted])
    const { data: accounts, error, refresh } = useResource(load, 'Could not load accounts.')
    const showSnackbar = useSnackbar()
    const [change, setChange] = useState<{ account: UserSummary; role: UserRole } | null>(null)

    async function apply() {
        if (!change) return
        const { account, role } = change
        setChange(null)
        try {
            await setUserRole(account.user_id, role)
            await refresh()
            showSnackbar(`${account.email} is now: ${ROLE_LABEL[role]}.`)
        } catch (err) {
            showSnackbar(err instanceof Error ? err.message : 'Could not change the role.', 'error')
        }
    }

    return (
        <Section
            title="Drivers and transport desk"
            description="A driver can be put on a vehicle. Transport desk staff can add credit for cash."
            action={
                canEdit && (
                    <SearchField label="Find any account" value={search} onChange={setSearch} />
                )
            }
            flush
        >
            {error && <Banner className="mx-5 mb-4">{error}</Banner>}
            <DataTable
                rows={accounts ?? []}
                rowKey={(a) => a.user_id}
                empty={
                    !accounts
                        ? 'Loading…'
                        : wanted.length >= 2
                          ? 'No account matches.'
                          : 'No drivers or desk staff yet. Search for an account to give it a role.'
                }
                columns={[
                    { header: 'Name', cell: (a) => a.full_name ?? a.username },
                    { header: 'Email', cell: (a) => a.email },
                    {
                        header: 'Role',
                        cell: (a) =>
                            canEdit ? (
                                <select
                                    aria-label={`Role of ${a.email}`}
                                    className="field-input !h-11 !w-full sm:!w-44 lg:!h-9"
                                    value={a.role}
                                    onChange={(e) =>
                                        setChange({ account: a, role: e.target.value as UserRole })
                                    }
                                >
                                    {(Object.keys(ROLE_LABEL) as UserRole[]).map((role) => (
                                        <option key={role} value={role}>
                                            {ROLE_LABEL[role]}
                                        </option>
                                    ))}
                                </select>
                            ) : (
                                ROLE_LABEL[a.role]
                            ),
                    },
                ]}
            />
            {change && (
                <Dialog
                    title={`Make ${change.account.email} ${ROLE_LABEL[change.role].toLowerCase()}?`}
                    description="It takes effect the next time they sign in. Until then, a sign-in made earlier keeps the old role."
                    submitLabel="Change role"
                    onClose={() => setChange(null)}
                    onSubmit={apply}
                />
            )}
        </Section>
    )
}
