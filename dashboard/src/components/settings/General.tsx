import { useState, type FormEvent } from 'react'
import { saveRules, type Settings } from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { TextField } from '../ui/Field'
import { Section } from '../ui/Section'
import { useAuth } from '../../hooks/useAuth'
import { useSnackbar } from '../../hooks/useSnackbar'
import { formatDateTime, formatNaira } from '../../lib/format'

// The rules of the service. Everyone here can read them; the super admin changes them.
export function General({
    settings,
    onSaved,
}: {
    settings: Settings
    onSaved: () => Promise<void>
}) {
    const { user } = useAuth()
    const canEdit = !!user?.is_super_admin
    const showSnackbar = useSnackbar()
    const [fare, setFare] = useState(String(settings.fare_naira))
    const [repeatSeconds, setRepeatSeconds] = useState(String(settings.repeat_tap_seconds))
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    async function save(patch: Parameters<typeof saveRules>[0]) {
        setSaving(true)
        setFormError(null)
        try {
            const next = await saveRules(patch)
            setFare(String(next.fare_naira))
            setRepeatSeconds(String(next.repeat_tap_seconds))
            await onSaved()
            showSnackbar('Settings saved.')
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save.')
        } finally {
            setSaving(false)
        }
    }

    function handleSubmit(event: FormEvent) {
        event.preventDefault()
        const naira = Number(fare)
        const seconds = Number(repeatSeconds)
        if (!Number.isInteger(naira) || naira < 1 || naira > 100_000) {
            return setFormError('The fare must be a whole number of naira from 1 to 100,000.')
        }
        if (!Number.isInteger(seconds) || seconds < 5 || seconds > 600) {
            return setFormError('The repeat-tap window must be from 5 to 600 seconds.')
        }
        // An untouched fare is left alone, so the server default stays in charge.
        save({
            fare_naira: naira === settings.fare_naira ? undefined : naira,
            repeat_tap_seconds: seconds,
        })
    }

    return (
        <>
            {!canEdit && <Banner tone="info">Only the super admin can change these.</Banner>}
            <Section title="Fare and tapping">
                <form onSubmit={handleSubmit} noValidate className="max-w-md space-y-4">
                    <TextField
                        label="Fare for one boarding (₦)"
                        inputMode="numeric"
                        value={fare}
                        disabled={!canEdit}
                        onChange={(e) => setFare(e.target.value)}
                        hint="One Transit Credit. A new fare applies to payments confirmed from now on; credits already bought still buy one boarding each."
                    />
                    <TextField
                        label="Repeat-tap window (seconds)"
                        inputMode="numeric"
                        value={repeatSeconds}
                        disabled={!canEdit}
                        onChange={(e) => setRepeatSeconds(e.target.value)}
                        hint="The same card tapped again on the same trip within this time is ignored. After it, a tap means getting off."
                    />
                    {formError && <Banner>{formError}</Banner>}
                    {canEdit && (
                        <div className="flex flex-wrap gap-2">
                            <Button type="submit" loading={saving}>
                                Save settings
                            </Button>
                            {settings.fare_source === 'settings' && (
                                <Button
                                    variant="text"
                                    disabled={saving}
                                    onClick={() => save({ fare_naira: null })}
                                >
                                    Use the server’s fare (
                                    {formatNaira(settings.server_default_fare_naira)})
                                </Button>
                            )}
                        </div>
                    )}
                </form>
                <p className="text-on-surface-variant mt-4 text-xs">
                    {settings.fare_source === 'server_default'
                        ? 'The fare comes from the server’s configuration; none has been set here.'
                        : 'The fare is the one set here.'}
                    {settings.updated_at &&
                        ` Last changed ${formatDateTime(settings.updated_at)}${settings.updated_by_name ? ` by ${settings.updated_by_name}` : ''}.`}
                </p>
            </Section>
        </>
    )
}
