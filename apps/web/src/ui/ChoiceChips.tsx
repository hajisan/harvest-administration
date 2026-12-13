import { useId } from 'react'

export interface ChoiceChipOption<T> {
  value: T
  label: string
  /** A detail under the label, e.g. the size. */
  small?: string
}

interface Props<T> {
  label: string
  options: readonly ChoiceChipOption<T>[]
  /** The chosen value, or `undefined` when none is chosen. */
  value: T | undefined
  onChange(value: T): void
}

/**
 * One choice among a few, at most six, as large chips (ChoiceChip in the design system). The
 * chosen chip is filled. For more choices, use `SelectButton`.
 */
export function ChoiceChips<T extends string | number>({
  label,
  options,
  value,
  onChange,
}: Props<T>) {
  const labelId = useId()
  return (
    <div className="hv-field">
      <span className="app-group-label" id={labelId}>
        {label}
      </span>
      <div className="app-chips" role="group" aria-labelledby={labelId}>
        {options.map((option) => (
          <button
            key={option.value}
            type="button"
            className="hv-chip"
            aria-pressed={option.value === value}
            onClick={() => onChange(option.value)}
          >
            {option.label}
            {option.small && <small>{option.small}</small>}
          </button>
        ))}
      </div>
    </div>
  )
}
