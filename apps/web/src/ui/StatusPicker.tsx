import { Icon, type Glyph } from './Icon'

export interface StatusOption<T extends string> {
  value: T
  /** The full word, for screen readers: "Sidste gang". */
  label: string
  /** The word on the tile, on one line: "Sidste". */
  tile: string
  icon: Glyph
}

interface Props<T extends string> {
  /** Names the group: "Status i uge 50". */
  label: string
  options: StatusOption<T>[]
  /** Nothing is chosen yet when it is `undefined`, e.g. for several crops at once (US-HL-04). */
  value: T | undefined
  onChange(value: T): void
}

/**
 * The crop's status as equally wide tiles with an icon over the word (StatusPicker in the design
 * system, built on `hv-seg-status`). The chosen tile is filled.
 */
export function StatusPicker<T extends string>({ label, options, value, onChange }: Props<T>) {
  return (
    <div className="hv-seg hv-seg-status" role="radiogroup" aria-label={label}>
      {options.map((option) => {
        const chosen = option.value === value
        return (
          <button
            key={option.value}
            type="button"
            role="radio"
            aria-checked={chosen}
            aria-pressed={chosen}
            aria-label={option.label}
            onClick={() => {
              if (!chosen) onChange(option.value)
            }}
          >
            <Icon icon={option.icon} />
            {option.tile}
          </button>
        )
      })}
    </div>
  )
}
