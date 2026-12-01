import { useCallback, useEffect, useState, type ReactNode } from 'react'
import { X } from 'lucide-react'
import { SnackbarContext, type ShowSnackbar } from './snackbar-context'
import { cn } from '../../lib/cn'

interface Message {
    id: number
    text: string
    tone: 'default' | 'error'
}

// Short confirmation of what just happened, bottom of the screen, one at a time.
export function SnackbarProvider({ children }: { children: ReactNode }) {
    const [message, setMessage] = useState<Message | null>(null)

    const show = useCallback<ShowSnackbar>((text, tone = 'default') => {
        setMessage({ id: Date.now(), text, tone })
    }, [])

    useEffect(() => {
        if (!message) return
        // Errors stay longer: they usually need reading twice.
        const timer = setTimeout(() => setMessage(null), message.tone === 'error' ? 8000 : 4000)
        return () => clearTimeout(timer)
    }, [message])

    return (
        <SnackbarContext.Provider value={show}>
            {children}
            <div
                role="status"
                aria-live="polite"
                className="pointer-events-none fixed inset-x-0 bottom-4 z-[2000] flex justify-center px-4"
            >
                {message && (
                    <div
                        key={message.id}
                        className={cn(
                            'shadow-float animate-enter pointer-events-auto flex max-w-lg items-center gap-3 rounded-lg py-2 pr-2 pl-4 text-white',
                            message.tone === 'error' ? 'bg-error' : 'bg-[#26302b]'
                        )}
                    >
                        <span className="py-1">{message.text}</span>
                        <button
                            type="button"
                            aria-label="Dismiss"
                            onClick={() => setMessage(null)}
                            className="rounded-full p-1.5 text-white/70 hover:bg-white/10 hover:text-white"
                        >
                            <X className="h-4 w-4" aria-hidden="true" />
                        </button>
                    </div>
                )}
            </div>
        </SnackbarContext.Provider>
    )
}
