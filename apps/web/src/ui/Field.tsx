import { useId, type InputHTMLAttributes, type ReactNode } from 'react'
import { CircleX } from 'lucide-react'
import { Icon } from './Icon'

interface Props extends Omit<InputHTMLAttributes<HTMLInputElement>, 'className'> {
  /** Always above the field. A placeholder is an example, never the label. */
  label: string
  hint?: ReactNode
  /** Says how to put the field right. Shown under it with an icon. */
  error?: string | null
  /** The unit after a number, e.g. "kr." or "g". */
  unit?: string
  /** A button inside the field at its end, e.g. the eye in `PasswordField`. */
  action?: ReactNode
  /** The label's id, for a button that belongs to the field. */
  labelId?: string
}

/** Label, input, hint and error together (Field in the design system). */
export function Field({
  label,
  hint,
  error,
  unit,
  action,
  labelId,
  id,
  'aria-invalid': invalid,
  ...input
}: Props) {
  const generatedId = useId()
  const inputId = id ?? generatedId
  const hintId = `${inputId}-hint`
  const errorId = `${inputId}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ')
  const field = (
    <input
      {...input}
      id={inputId}
      className="hv-input"
      aria-invalid={error ? true : invalid}
      aria-describedby={describedBy || undefined}
    />
  )
  return (
    <div className="hv-field">
      <label id={labelId} htmlFor={inputId}>
        {label}
      </label>
      {unit && (
        <span className="app-input-unit">
          {field}
          <span aria-hidden="true">{unit}</span>
        </span>
      )}
      {action && (
        <span className="app-input-action">
          {field}
          {action}
        </span>
      )}
      {!unit && !action && field}
      {hint && <small id={hintId}>{hint}</small>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  )
}

/** An error under a field or a group of choices, with the icon for a field error. */
export function FieldError({ id, children }: { id?: string; children: ReactNode }) {
  return (
    <span id={id} className="hv-field-error" role="alert">
      <Icon icon={CircleX} />
      {children}
    </span>
  )
}
