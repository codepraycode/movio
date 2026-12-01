import { useState } from 'react'
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react'
import { createRoute, updateRoute, type RouteRecord, type RouteStop } from '../lib/api'
import { Banner } from './ui/Banner'
import { Button, IconButton } from './ui/Button'
import { Dialog } from './ui/Dialog'
import { TextField } from './ui/Field'

// While typing, coordinates are text: converting early turns an empty box into
// 0 and silently puts the stop in the Atlantic.
interface StopDraft {
    key: number
    name: string
    lat: string
    lng: string
}

let nextKey = 0
const blankStop = (): StopDraft => ({ key: ++nextKey, name: '', lat: '', lng: '' })

const toDraft = (stop: RouteStop): StopDraft => ({
    key: ++nextKey,
    name: stop.name,
    lat: String(stop.lat),
    lng: String(stop.lng),
})

const isCoordinate = (text: string, limit: number) =>
    text.trim() !== '' && Math.abs(Number(text)) <= limit

export function RouteDialog({
    route,
    onClose,
    onSaved,
}: {
    route: RouteRecord | null // null = create
    onClose: () => void
    onSaved: (message: string) => void
}) {
    const [routeName, setRouteName] = useState(route?.route_name ?? '')
    const [stops, setStops] = useState<StopDraft[]>(
        () => route?.stops.map(toDraft) ?? [blankStop(), blankStop()]
    )
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)

    function setField(index: number, field: 'name' | 'lat' | 'lng', value: string) {
        setStops((prev) => prev.map((s, i) => (i === index ? { ...s, [field]: value } : s)))
    }

    // Stop order is the order along the route, so it must be editable.
    function move(index: number, by: -1 | 1) {
        setStops((prev) => {
            const next = [...prev]
            ;[next[index], next[index + by]] = [next[index + by], next[index]]
            return next
        })
    }

    async function handleSubmit() {
        if (!routeName.trim()) {
            setFormError('Route name is required.')
            return
        }
        if (stops.some((s) => !s.name.trim())) {
            setFormError('Every stop needs a name.')
            return
        }
        const bad = stops.findIndex((s) => !isCoordinate(s.lat, 90) || !isCoordinate(s.lng, 180))
        if (bad !== -1) {
            setFormError(`Stop ${bad + 1} needs a valid latitude and longitude.`)
            return
        }

        const cleaned = stops.map((s) => ({ name: s.name, lat: Number(s.lat), lng: Number(s.lng) }))
        setSaving(true)
        setFormError(null)
        try {
            if (route) {
                await updateRoute(route.route_id, { route_name: routeName, stops: cleaned })
            } else {
                await createRoute(routeName, cleaned)
            }
            onSaved(`Route “${routeName}” saved.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save route.')
            setSaving(false)
        }
    }

    return (
        <Dialog
            title={route ? 'Edit route' : 'New route'}
            submitLabel={route ? 'Save changes' : 'Create route'}
            onSubmit={handleSubmit}
            onClose={onClose}
            busy={saving}
            wide
        >
            <TextField
                label="Route name"
                value={routeName}
                onChange={(e) => setRouteName(e.target.value)}
                placeholder="e.g. South Gate to West Gate"
                autoFocus
            />

            <fieldset>
                <legend className="mb-2 text-[13px] font-medium">
                    Stops, in order (at least 2)
                </legend>
                <ol className="space-y-2">
                    {stops.map((stop, i) => (
                        <li key={stop.key} className="flex flex-wrap items-center gap-2">
                            <span className="border-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[11px]">
                                {i + 1}
                            </span>
                            <input
                                aria-label={`Stop ${i + 1} name`}
                                value={stop.name}
                                onChange={(e) => setField(i, 'name', e.target.value)}
                                placeholder="Stop name"
                                className="field-input min-w-40 flex-1"
                            />
                            <input
                                aria-label={`Stop ${i + 1} latitude`}
                                inputMode="decimal"
                                value={stop.lat}
                                onChange={(e) => setField(i, 'lat', e.target.value)}
                                placeholder="Latitude"
                                className="field-input !w-28 font-mono"
                            />
                            <input
                                aria-label={`Stop ${i + 1} longitude`}
                                inputMode="decimal"
                                value={stop.lng}
                                onChange={(e) => setField(i, 'lng', e.target.value)}
                                placeholder="Longitude"
                                className="field-input !w-28 font-mono"
                            />
                            <span className="flex">
                                <IconButton
                                    icon={ArrowUp}
                                    label={`Move stop ${i + 1} up`}
                                    disabled={i === 0}
                                    onClick={() => move(i, -1)}
                                />
                                <IconButton
                                    icon={ArrowDown}
                                    label={`Move stop ${i + 1} down`}
                                    disabled={i === stops.length - 1}
                                    onClick={() => move(i, 1)}
                                />
                                <IconButton
                                    icon={Trash2}
                                    label={`Remove stop ${i + 1}`}
                                    disabled={stops.length <= 2}
                                    onClick={() =>
                                        setStops((prev) => prev.filter((_, j) => j !== i))
                                    }
                                />
                            </span>
                        </li>
                    ))}
                </ol>
                <Button
                    size="sm"
                    variant="text"
                    icon={Plus}
                    className="mt-2"
                    onClick={() => setStops((prev) => [...prev, blankStop()])}
                >
                    Add stop
                </Button>
            </fieldset>

            {formError && <Banner>{formError}</Banner>}
        </Dialog>
    )
}
