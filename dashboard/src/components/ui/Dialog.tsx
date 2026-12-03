import { useEffect, useId, useRef, type FormEvent, type ReactNode } from 'react'
import { Button } from './Button'
import { cn } from '../../lib/cn'

interface DialogProps {
    title: string
    description?: ReactNode
    submitLabel: string
    onSubmit: () => void
    onClose: () => void
    busy?: boolean
    destructive?: boolean
    wide?: boolean
    children?: ReactNode
}

// A modal form on the native <dialog> element: the browser provides the focus
// trap, the Escape key and the layer above everything (maps included). Render it
// only while it should be open.
export function Dialog({
    title,
    description,
    submitLabel,
    onSubmit,
    onClose,
    busy,
    destructive,
    wide,
    children,
}: DialogProps) {
    const ref = useRef<HTMLDialogElement>(null)
    const titleId = useId()

    useEffect(() => {
        const dialog = ref.current
        if (dialog && !dialog.open) dialog.showModal()
        return () => dialog?.close()
    }, [])

    function handleSubmit(event: FormEvent) {
        event.preventDefault()
        onSubmit()
    }

    return (
        <dialog
            ref={ref}
            aria-labelledby={titleId}
            // Escape: let the parent decide, and never drop a save half-way.
            onCancel={(e) => {
                e.preventDefault()
                if (!busy) onClose()
            }}
            // Phones: a sheet pinned to the bottom edge, where the thumb is. From `sm` up:
            // the centred card.
            className={cn(
                'bg-surface-lowest text-on-surface shadow-float animate-enter m-auto w-[calc(100vw-2rem)] overflow-hidden rounded-[28px] p-0',
                'max-sm:mt-auto max-sm:mb-0 max-sm:max-h-none max-sm:w-full max-sm:max-w-none max-sm:rounded-b-none',
                wide ? 'max-w-2xl' : 'max-w-md'
            )}
        >
            <form
                onSubmit={handleSubmit}
                noValidate
                className="flex max-h-[calc(100dvh-2rem)] flex-col max-sm:max-h-[92dvh]"
            >
                {/* The fields scroll; the buttons below stay in view on a long form. */}
                <div className="min-h-0 flex-1 overflow-y-auto overscroll-contain p-6 pb-0 max-sm:p-5 max-sm:pb-0">
                    <h2 id={titleId} className="text-lg font-semibold">
                        {title}
                    </h2>
                    {description && (
                        <p className="text-on-surface-variant mt-2 leading-relaxed">
                            {description}
                        </p>
                    )}
                    {children && <div className="mt-5 space-y-4">{children}</div>}
                </div>
                <div className="flex shrink-0 justify-end gap-2 p-6 max-sm:grid max-sm:grid-cols-2 max-sm:px-5 max-sm:pt-4 max-sm:pb-[max(1.25rem,env(safe-area-inset-bottom))]">
                    <Button variant="text" onClick={onClose} disabled={busy}>
                        Cancel
                    </Button>
                    <Button
                        type="submit"
                        variant={destructive ? 'danger' : 'filled'}
                        loading={busy}
                    >
                        {submitLabel}
                    </Button>
                </div>
            </form>
        </dialog>
    )
}
