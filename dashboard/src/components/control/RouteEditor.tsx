import { useState, type FormEvent } from 'react'
import { ArrowDown, ArrowUp, MapPin, Plus, Route as RouteIcon, RotateCcw, Trash2 } from 'lucide-react'
import { createRoute, updateRoute } from '../../lib/api'
import { Banner } from '../ui/Banner'
import { Button, IconButton } from '../ui/Button'
import { TextField } from '../ui/Field'
import { PanelHeader } from './PanelHeader'
import { pointTitle } from './point-title'
import {
    bendsOf,
    lineOf,
    positionOf,
    type PointDraft,
    type RouteDraftEditor,
} from '../../hooks/useRouteDraft'
import { pinLabel, pinRole } from '../map/route-pins'
import { isOnCampus } from '../map/campus'
import { useMediaQuery } from '../../hooks/useMediaQuery'
import { cn } from '../../lib/cn'

// Draws a route: each point gets a label and a position, picked on the map.
export function RouteEditor({
    editor,
    onSaved,
}: {
    editor: RouteDraftEditor
    onSaved: (routeId: string, message: string) => void
}) {
    const [formError, setFormError] = useState<string | null>(null)
    const [saving, setSaving] = useState(false)
    const verb = useMediaQuery('(pointer: coarse)') ? 'Tap' : 'Click'
    const { draft } = editor
    if (!draft) return null
    const count = draft.points.length

    async function handleSubmit(event: FormEvent) {
        event.preventDefault()
        if (!draft) return
        const name = draft.name.trim()
        if (!name) return setFormError('Give the route a name.')

        const unlabelled = draft.points.findIndex((p) => !p.name.trim())
        if (unlabelled !== -1) {
            return setFormError(`${pointTitle(unlabelled, count)} needs a label.`)
        }
        const unplaced = draft.points.findIndex((p) => !positionOf(p))
        if (unplaced !== -1) {
            return setFormError(`${pointTitle(unplaced, count)} needs a pin on the map.`)
        }

        const stops = draft.points.map((p) => {
            const [lat, lng] = positionOf(p)!
            return { name: p.name.trim(), lat, lng }
        })
        // The road line, origin pin to destination pin; null = none drawn (an edit
        // then sends null so a line that was cleared is cleared on the server too).
        const path = lineOf(draft)?.map(([lat, lng]) => ({ lat, lng })) ?? null
        setSaving(true)
        setFormError(null)
        try {
            const saved = draft.routeId
                ? await updateRoute(draft.routeId, { route_name: name, stops, path })
                : await createRoute(name, stops, path)
            onSaved(saved.route_id, `Route “${name}” saved.`)
        } catch (err) {
            setFormError(err instanceof Error ? err.message : 'Could not save the route.')
            setSaving(false)
        }
    }

    return (
        <form onSubmit={handleSubmit} noValidate>
            <PanelHeader
                title={draft.routeId ? 'Edit route' : 'New route'}
                subtitle={`${verb} the map to drop a pin. Drag a pin to adjust it.`}
                onBack={editor.close}
            />

            <div className="space-y-4 px-5 py-4">
                <TextField
                    label="Route name"
                    value={draft.name}
                    onChange={(e) => editor.setName(e.target.value)}
                    placeholder="e.g. South Gate to West Gate"
                    autoFocus
                />

                <ol className="space-y-3">
                    {draft.points.map((point, i) => (
                        <PointFields
                            key={point.key}
                            point={point}
                            index={i}
                            count={count}
                            editor={editor}
                        />
                    ))}
                </ol>

                <Button size="sm" variant="outlined" icon={Plus} onClick={editor.addStop}>
                    Add stop
                </Button>

                <RoadLine editor={editor} />

                {formError && <Banner>{formError}</Banner>}
            </div>

            <div className="border-outline-variant bg-surface-lowest sticky bottom-0 flex justify-end gap-2 border-t px-5 py-3">
                <Button variant="text" onClick={editor.close} disabled={saving}>
                    Cancel
                </Button>
                <Button type="submit" loading={saving}>
                    {draft.routeId ? 'Save changes' : 'Create route'}
                </Button>
            </div>
        </form>
    )
}

// The road line: starts straight between the two end pins, then the admin bends it
// onto the road on the map. Students see this line, not the straight one.
function RoadLine({ editor }: { editor: RouteDraftEditor }) {
    const verb = useMediaQuery('(pointer: coarse)') ? 'Tap' : 'Click'
    const { draft } = editor
    if (!draft) return null
    const line = draft.line
    // The ends of the line are the origin and destination pins, so both must be placed.
    const endsPlaced =
        positionOf(draft.points[0]) !== null &&
        positionOf(draft.points[draft.points.length - 1]) !== null

    return (
        <section className="border-outline-variant rounded-xl border p-3">
            <h3 className="text-[13px] font-semibold">Road line</h3>
            {line ? (
                <>
                    <p className="text-on-surface-variant mt-1 text-xs">
                        The line passes through your stops. Drag a round handle to bend it onto the
                        road. {verb} the line to add a handle. Double-{verb.toLowerCase()} a handle
                        to remove it. To move the line at a stop, drag that stop's pin.
                    </p>
                    <p className="text-on-surface-variant mt-1 font-mono text-xs">
                        {bendsOf(line).length} bend{bendsOf(line).length === 1 ? '' : 's'}
                    </p>
                    <div className="mt-2 flex flex-wrap gap-2">
                        <Button size="sm" variant="text" icon={RotateCcw} onClick={editor.startLine}>
                            Reset to stops
                        </Button>
                        <Button size="sm" variant="text" icon={Trash2} onClick={editor.clearLine}>
                            Remove line
                        </Button>
                    </div>
                </>
            ) : (
                <>
                    <p className="text-on-surface-variant mt-1 text-xs">
                        Maps show straight lines between stops for now. Draw the line along the
                        road so students see the real route. It starts through your stops and
                        you bend it onto the road.
                    </p>
                    <Button
                        size="sm"
                        variant="tonal"
                        icon={RouteIcon}
                        className="mt-2"
                        disabled={!endsPlaced}
                        onClick={editor.startLine}
                    >
                        Draw road line
                    </Button>
                    {!endsPlaced && (
                        <p className="text-on-surface-variant mt-1 text-xs">
                            Place the origin and destination pins first.
                        </p>
                    )}
                </>
            )}
        </section>
    )
}

function PointFields({
    point,
    index,
    count,
    editor,
}: {
    point: PointDraft
    index: number
    count: number
    editor: RouteDraftEditor
}) {
    const verb = useMediaQuery('(pointer: coarse)') ? 'Tap' : 'Click'
    const title = pointTitle(index, count)
    const placing = editor.placing === point.key
    const position = positionOf(point)
    const isStop = pinRole(index, count) === 'stop'

    return (
        <li
            className={cn(
                'rounded-xl border p-3',
                placing ? 'border-primary ring-primary ring-1' : 'border-outline-variant'
            )}
        >
            <div className="mb-2 flex items-center gap-2">
                <span
                    aria-hidden="true"
                    className="border-primary flex h-6 w-6 shrink-0 items-center justify-center rounded-full border-2 font-mono text-[11px]"
                >
                    {pinLabel(index, count)}
                </span>
                <span className="flex-1 text-[13px] font-semibold">{title}</span>
                <IconButton
                    icon={ArrowUp}
                    label={`Move ${title} earlier`}
                    disabled={index === 0}
                    onClick={() => editor.reorder(index, -1)}
                />
                <IconButton
                    icon={ArrowDown}
                    label={`Move ${title} later`}
                    disabled={index === count - 1}
                    onClick={() => editor.reorder(index, 1)}
                />
                {isStop && (
                    <IconButton
                        icon={Trash2}
                        label={`Remove ${title}`}
                        onClick={() => editor.removeStop(point.key)}
                    />
                )}
            </div>

            <input
                aria-label={`${title} label`}
                value={point.name}
                onChange={(e) => editor.setPoint(point.key, { name: e.target.value })}
                placeholder="Label, e.g. South Gate"
                className="field-input"
            />
            <div className="mt-2 grid grid-cols-2 gap-2">
                {(['lat', 'lng'] as const).map((axis) => (
                    <input
                        key={axis}
                        aria-label={`${title} ${axis === 'lat' ? 'latitude' : 'longitude'}`}
                        inputMode="decimal"
                        value={point[axis]}
                        onChange={(e) => editor.setPoint(point.key, { [axis]: e.target.value })}
                        placeholder={axis === 'lat' ? 'Latitude' : 'Longitude'}
                        className="field-input font-mono"
                    />
                ))}
            </div>
            <Button
                size="sm"
                variant={placing ? 'filled' : 'text'}
                icon={MapPin}
                className="mt-2"
                aria-pressed={placing}
                onClick={() => editor.setPlacing(placing ? null : point.key)}
            >
                {placing ? `${verb} the map…` : position ? 'Move pin' : 'Pick on map'}
            </Button>
            {position && !isOnCampus(...position) && (
                <p className="text-warning mt-1 text-xs">This point is off campus.</p>
            )}
        </li>
    )
}
