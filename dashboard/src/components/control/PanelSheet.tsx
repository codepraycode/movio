import { useRef, type PointerEvent, type ReactNode } from 'react'
import { cn } from '../../lib/cn'
import {
    PEEK_PX,
    FULL_GAP_PX,
    ORDER,
    TAP_SLOP_PX,
    FLICK_MS,
    snapHeights,
    type Snap,
} from './sheet-snap'

// The handle on the sheet's top edge. Drag it to move the sheet; tap it to step to the
// next height. `onDrag` reports the height while the finger is down (null when it lifts).
export function SheetHandle({
    snap,
    onSnap,
    onDrag,
    containerHeight,
}: {
    snap: Snap
    onSnap: (snap: Snap) => void
    onDrag: (height: number | null) => void
    containerHeight: () => number
}) {
    const gesture = useRef<{
        startY: number
        startHeight: number
        lastY: number
        lastT: number
        velocity: number // px per ms, positive = moving up
        moved: boolean
    } | null>(null)

    const container = () => containerHeight()
    const clamp = (h: number) => Math.min(Math.max(h, PEEK_PX), container() - FULL_GAP_PX)

    function down(e: PointerEvent<HTMLButtonElement>) {
        e.currentTarget.setPointerCapture(e.pointerId)
        gesture.current = {
            startY: e.clientY,
            startHeight: snapHeights(container())[snap],
            lastY: e.clientY,
            lastT: e.timeStamp,
            velocity: 0,
            moved: false,
        }
    }

    function move(e: PointerEvent<HTMLButtonElement>) {
        const g = gesture.current
        if (!g) return
        if (Math.abs(e.clientY - g.startY) > TAP_SLOP_PX) g.moved = true
        if (!g.moved) return
        const dt = e.timeStamp - g.lastT
        if (dt > 0) g.velocity = (g.lastY - e.clientY) / dt
        g.lastY = e.clientY
        g.lastT = e.timeStamp
        onDrag(clamp(g.startHeight + (g.startY - e.clientY)))
    }

    function up(e: PointerEvent<HTMLButtonElement>) {
        const g = gesture.current
        gesture.current = null
        if (!g) return
        onDrag(null)
        if (!g.moved) {
            // A tap steps up through the heights, and from the top back to the peek.
            onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length])
            return
        }
        // Settle on the height nearest to where the finger was heading.
        const heights = snapHeights(container())
        const projected = clamp(g.startHeight + (g.startY - e.clientY) + g.velocity * FLICK_MS)
        const nearest = ORDER.reduce((best, s) =>
            Math.abs(heights[s] - projected) < Math.abs(heights[best] - projected) ? s : best
        )
        onSnap(nearest)
    }

    return (
        <button
            type="button"
            aria-label={snap === 'full' ? 'Lower the list' : 'Raise the list'}
            onPointerDown={down}
            onPointerMove={move}
            onPointerUp={up}
            onPointerCancel={() => {
                gesture.current = null
                onDrag(null)
            }}
            // Keyboard and screen readers: Enter / Space arrive as a click with no pointer.
            onClick={(e) => {
                if (e.detail === 0) onSnap(ORDER[(ORDER.indexOf(snap) + 1) % ORDER.length])
            }}
            className="flex h-7 w-full shrink-0 touch-none items-center justify-center lg:hidden"
        >
            <span className="bg-outline-variant h-1 w-10 rounded-full" />
        </button>
    )
}

// The sheet itself: the heights, the rounded top edge and the content that scrolls.
export function PanelSheetFrame({
    id,
    label,
    dragging,
    hiddenOnWide,
    collapsed,
    children,
}: {
    id: string
    label: string
    dragging: boolean
    hiddenOnWide: boolean // the laptop panel can be hidden; the phone sheet never is
    collapsed: boolean // phone sheet at its peek: the list below the tabs is out of reach
    children: ReactNode
}) {
    return (
        <section
            id={id}
            aria-label={label}
            data-collapsed={collapsed}
            className={cn(
                'bg-surface-lowest border-outline-variant absolute inset-x-0 bottom-0 z-[1100] flex h-[var(--sheet-h)] min-h-0 flex-col overflow-hidden rounded-t-[28px] shadow-[0_-2px_14px_rgb(15_28_22/0.16)] lg:static lg:z-auto lg:h-auto lg:w-[28rem] lg:shrink-0 lg:rounded-none lg:border-l lg:shadow-none',
                !dragging && 'transition-[height] duration-200 ease-out',
                hiddenOnWide && 'lg:hidden'
            )}
        >
            {children}
        </section>
    )
}
