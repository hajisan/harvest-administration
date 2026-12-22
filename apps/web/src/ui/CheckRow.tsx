import { Check } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Icon } from './Icon'

interface Props {
  /** Line 1: the crop. Shortened with "…" when too long. */
  title: string
  /** Line 2, never empty: a badge when done, grey text otherwise. */
  sub: ReactNode
  /** The amount on the right. */
  end?: ReactNode
  checked: boolean
  /** What ticking the box does, for screen readers: "Spinat til Restaurant A høstet". */
  checkLabel: string
  onToggle(): void
  /** Opens the line in the detail panel on an iPad. Without it the whole row ticks the box. */
  onSelect?(): void
  selected?: boolean
}

/**
 * A row of a list that is ticked off, as on the design board for Dagens høst: the Checkbox's box
 * before a ListRow. On a phone the whole row is the checkbox. On an iPad the box ticks and the rest
 * of the row opens the line, as two buttons side by side, because a button cannot hold another.
 */
export function CheckRow({
  title,
  sub,
  end,
  checked,
  checkLabel,
  onToggle,
  onSelect,
  selected = false,
}: Props) {
  const titleId = useId()
  const box = (
    <span className="hv-check-box" aria-hidden={onSelect ? undefined : 'true'}>
      <Icon icon={Check} />
    </span>
  )
  const content = (
    <>
      <span className="hv-row-main">
        <span id={titleId} className="hv-row-title">
          {title}
        </span>
        {typeof sub === 'string' ? <span className="hv-row-sub">{sub}</span> : sub}
      </span>
      {end !== undefined && <span className="hv-row-end">{end}</span>}
    </>
  )
  if (!onSelect) {
    return (
      <li aria-labelledby={titleId}>
        <button
          type="button"
          className="hv-row hv-check app-check-row"
          role="checkbox"
          aria-checked={checked}
          aria-label={checkLabel}
          onClick={onToggle}
        >
          {box}
          {content}
        </button>
      </li>
    )
  }
  return (
    <li aria-labelledby={titleId} className="app-check-row-split">
      <div className="hv-row" aria-current={selected ? 'true' : undefined}>
        <button
          type="button"
          className="hv-check app-check-row-box"
          role="checkbox"
          aria-checked={checked}
          aria-label={checkLabel}
          onClick={onToggle}
        >
          {box}
        </button>
        <button type="button" className="app-check-row-open" onClick={onSelect}>
          {content}
        </button>
      </div>
    </li>
  )
}
