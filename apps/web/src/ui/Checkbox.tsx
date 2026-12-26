import { Check } from 'lucide-react'
import { Icon } from './Icon'
import type { ReactNode } from 'react'

interface Props {
  checked: boolean
  onChange(checked: boolean): void
  /** For a choice that is shown but cannot be changed, such as one's own administrator role. */
  disabled?: boolean
  children: ReactNode
}

/** Chooses several things in a list. The whole row can be tapped (Checkbox in the design system). */
export function Checkbox({ checked, onChange, disabled = false, children }: Props) {
  return (
    <button
      type="button"
      className="hv-check"
      role="checkbox"
      aria-checked={checked}
      disabled={disabled}
      onClick={() => onChange(!checked)}
    >
      <span className="hv-check-box">
        <Icon icon={Check} />
      </span>
      <span>{children}</span>
    </button>
  )
}
