// The Control Room's panel on a phone: a sheet over the bottom of the map that can
// be dragged between three heights. From `lg` up it is the plain side panel instead
// (the parent decides; this component only draws the phone version's handle).
export type Snap = 'peek' | 'half' | 'full'

export const ORDER: Snap[] = ['peek', 'half', 'full']

// The sheet's height for each snap, as a CSS length the map overlays can use too
// (see `--sheet-h` in ControlRoom). Percentages are of the Control Room's own box.
export const SNAP_HEIGHT: Record<Snap, string> = {
    peek: '4.75rem', // the handle and the tabs: 28 + 48 px
    half: '52%',
    full: 'calc(100% - 3.5rem)', // leaves a strip of map for the top buttons
}

export const PEEK_PX = 76
export const FULL_GAP_PX = 56
const HALF_SHARE = 0.52
// A drag shorter than this was a tap.
export const TAP_SLOP_PX = 6
// How far ahead the finger's speed is projected when choosing where to settle.
export const FLICK_MS = 140

export function snapHeights(container: number): Record<Snap, number> {
    return {
        peek: PEEK_PX,
        half: Math.round(container * HALF_SHARE),
        full: container - FULL_GAP_PX,
    }
}
