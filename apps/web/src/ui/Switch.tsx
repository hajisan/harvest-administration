import type { ReactNode } from 'react'

interface Props {
  checked: boolean
  onChange(checked: boolean): void
  /** What is true when the switch is on: "Faktureres hver måned". */
  children: ReactNode
}

/** Turns one setting on or off. The whole row can be tapped (Switch in the design system). */
export function Switch({ checked, onChange, children }: Props) {
  return (
    <button
      type="button"
      className="hv-switch"
      role="switch"
      aria-checked={checked}
      onClick={() => onChange(!checked)}
    >
      <span className="hv-switch-track" aria-hidden="true" />
      {children}
    </button>
  )
}
