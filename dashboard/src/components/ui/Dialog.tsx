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
            className={cn(
                'bg-surface-lowest text-on-surface shadow-float animate-enter m-auto w-[calc(100vw-2rem)] overflow-hidden rounded-[28px] p-0',
                wide ? 'max-w-2xl' : 'max-w-md'
            )}
        >
            <form
                onSubmit={handleSubmit}
                noValidate
                className="max-h-[calc(100dvh-2rem)] overflow-y-auto p-6"
            >
                <h2 id={titleId} className="text-lg font-semibold">
                    {title}
                </h2>
                {description && (
                    <p className="text-on-surface-variant mt-2 leading-relaxed">{description}</p>
                )}
                {children && <div className="mt-5 space-y-4">{children}</div>}
                <div className="mt-6 flex justify-end gap-2">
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
