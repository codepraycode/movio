import { useId, type InputHTMLAttributes, type ReactNode, type SelectHTMLAttributes } from 'react'
import { Search } from 'lucide-react'
import { cn } from '../../lib/cn'

interface FieldProps {
    label: string
    hint?: string
}

function Field({ id, label, hint, children }: FieldProps & { id: string; children: ReactNode }) {
    return (
        <div className="min-w-0">
            <label htmlFor={id} className="mb-1.5 block text-[13px] font-medium">
                {label}
            </label>
            {children}
            {hint && <p className="text-on-surface-variant mt-1.5 text-xs">{hint}</p>}
        </div>
    )
}

type TextFieldProps = FieldProps & InputHTMLAttributes<HTMLInputElement>

export function TextField({ label, hint, className, ...props }: TextFieldProps) {
    const id = useId()
    return (
        <Field id={id} label={label} hint={hint}>
            <input id={id} className={cn('field-input', className)} {...props} />
        </Field>
    )
}

type SelectFieldProps = FieldProps & SelectHTMLAttributes<HTMLSelectElement>

export function SelectField({ label, hint, className, children, ...props }: SelectFieldProps) {
    const id = useId()
    return (
        <Field id={id} label={label} hint={hint}>
            <select id={id} className={cn('field-input', className)} {...props}>
                {children}
            </select>
        </Field>
    )
}

export function SearchField({
    value,
    onChange,
    label,
}: {
    value: string
    onChange: (value: string) => void
    label: string
}) {
    return (
        <div className="relative w-full sm:w-72">
            <Search
                className="text-on-surface-variant pointer-events-none absolute top-1/2 left-3.5 h-4 w-4 -translate-y-1/2"
                aria-hidden="true"
            />
            <input
                type="search"
                aria-label={label}
                placeholder={label}
                value={value}
                onChange={(e) => onChange(e.target.value)}
                className="field-input !h-10 !rounded-full !pl-10"
            />
        </div>
    )
}
