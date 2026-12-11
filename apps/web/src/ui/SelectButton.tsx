import { ChevronDown } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { FieldError } from './Field'
import { Icon } from './Icon'

export interface SelectOption {
  value: string
  label: string
  disabled?: boolean
}

interface Props {
  label: string
  name?: string
  value: string
  options: readonly SelectOption[]
  onChange(value: string): void
  hint?: ReactNode
  error?: string | null
}

/**
 * One value from a list, drawn as the design system's menu button. Unlike the Menu in the design
 * system, the list is the phone's own: a native select lies invisibly over the button, so iPad and
 * iPhone open their wheel and screen readers meet an ordinary select (decided in #112).
 */
export function SelectButton({ label, name, value, options, onChange, hint, error }: Props) {
  const id = useId()
  const chosen = options.find((option) => option.value === value)
  const hintId = `${id}-hint`
  const errorId = `${id}-error`
  const describedBy = [hint ? hintId : null, error ? errorId : null].filter(Boolean).join(' ')
  return (
    <div className="hv-field">
      <label htmlFor={id}>{label}</label>
      <span className="hv-menu-wrap app-select">
        <span className="hv-menu-btn" aria-hidden="true">
          <span>{chosen?.label ?? ''}</span>
          <Icon icon={ChevronDown} />
        </span>
        <select
          id={id}
          name={name}
          value={value}
          aria-invalid={error ? true : undefined}
          aria-describedby={describedBy || undefined}
          onChange={(event) => onChange(event.target.value)}
        >
          {options.map((option) => (
            <option key={option.value} value={option.value} disabled={option.disabled}>
              {option.label}
            </option>
          ))}
        </select>
      </span>
      {hint && <small id={hintId}>{hint}</small>}
      {error && <FieldError id={errorId}>{error}</FieldError>}
    </div>
  )
}
