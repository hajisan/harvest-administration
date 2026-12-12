import { Minus, Plus } from 'lucide-react'
import { Icon } from './Icon'

interface Props {
  /** Carries the unit, so the value is only the number: "Antal × kasse". */
  label: string
  /** In grey under the label: "Uge 49: 5 × kasse". */
  last?: string
  value: number
  min?: number
  max?: number
  onChange(value: number): void
}

/**
 * Counts small numbers up and down without a keyboard, in a `hv-qty` row with the label to the
 * left (Stepper in the design system). Only whole steps: a half crate is a container of its own
 * (D5 in docs/design/data-model.md).
 */
export function Stepper({ label, last, value, min = 1, max = 999, onChange }: Props) {
  return (
    <div className="hv-qty" role="group" aria-label={label}>
      <div className="hv-qty-text">
        <span className="label">{label}</span>
        {last && <span className="hv-qty-last">{last}</span>}
      </div>
      <div className="hv-stepper">
        <button
          type="button"
          aria-label="Færre"
          onClick={() => {
            if (value > min) onChange(value - 1)
          }}
        >
          <Icon icon={Minus} />
        </button>
        <output aria-live="polite">{value}</output>
        <button
          type="button"
          aria-label="Flere"
          onClick={() => {
            if (value < max) onChange(value + 1)
          }}
        >
          <Icon icon={Plus} />
        </button>
      </div>
    </div>
  )
}
