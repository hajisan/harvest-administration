export interface Segment<T> {
  value: T
  label: string
}

interface Props<T> {
  /** What is chosen between, for screen readers: "Periode". */
  label: string
  /** Two to four views of the same content. */
  segments: readonly Segment<T>[]
  value: T
  onChange(value: T): void
}

/**
 * Switches between views of the same content, e.g. week, month and year (SegmentedControl in the
 * design system). The chosen segment is filled. Never used to move between screens.
 */
export function SegmentedControl<T extends string>({ label, segments, value, onChange }: Props<T>) {
  return (
    <div className="hv-seg" role="group" aria-label={label}>
      {segments.map((segment) => (
        <button
          key={segment.value}
          type="button"
          aria-pressed={segment.value === value}
          onClick={() => onChange(segment.value)}
        >
          {segment.label}
        </button>
      ))}
    </div>
  )
}
