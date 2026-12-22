import { ChevronDown, ChevronRight } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Icon, type Glyph } from './Icon'

interface RowProps {
  /** Line 1: the thing's name, shortened with "…" when too long. */
  title: string
  /** Line 2, never empty: grey text, or a badge when something deviates. */
  sub: ReactNode
  /** The amount on the right. */
  end?: ReactNode
  /** A picture before the text, such as a container's icon on its plate. */
  leading?: ReactNode
  selected?: boolean
  /** Shows the thing in the detail panel. Without it the row only shows, e.g. a weighing. */
  onSelect?(): void
}

/**
 * One row in the list on the left of a list and detail page (ListRow in the design system). The row
 * is a button that shows the thing in the detail panel, or plain text when nothing opens. The list
 * item is named by the title, so the row can be found by its name.
 */
export function ListRow({ title, sub, end, leading, selected = false, onSelect }: RowProps) {
  const titleId = useId()
  const content = (
    <>
      {leading}
      <span className="hv-row-main">
        <span id={titleId} className="hv-row-title">
          {title}
        </span>
        {typeof sub === 'string' ? <span className="hv-row-sub">{sub}</span> : sub}
      </span>
      {end !== undefined && <span className="hv-row-end">{end}</span>}
    </>
  )
  return (
    <li aria-labelledby={titleId}>
      {onSelect ? (
        <button
          type="button"
          className="hv-row"
          aria-current={selected ? 'true' : undefined}
          onClick={onSelect}
        >
          {content}
        </button>
      ) : (
        <div className="hv-row">{content}</div>
      )}
    </li>
  )
}

interface GroupProps {
  label: string
  count: number
  /**
   * An icon before the label in the status colour, e.g. a tick in `success` on «Vejet i dag», where
   * the finished lines are gathered (ListRow in the design system).
   */
  done?: Glyph
}

/** A group heading in a list, e.g. a category, with the number of rows in it. */
export function ListGroup({ label, count, done }: GroupProps) {
  return (
    // Presentation, so the heading is read as text and the rows stay the only list items.
    <li className={`hv-list-group${done ? ' app-list-group-done' : ''}`} role="presentation">
      {done ? (
        <span className="app-list-group-label">
          <Icon icon={done} />
          {label}
        </span>
      ) : (
        label
      )}{' '}
      <span>{count}</span>
    </li>
  )
}

interface FoldingGroupProps {
  label: string
  /** The number of rows in the group, also while it is collapsed. */
  count: number
  /** How many of them are chosen. Shown as «2 valgt», so a collapsed group says what is in it. */
  chosen: number
  open: boolean
  /** Without it the group cannot be collapsed for now, e.g. while searching. */
  onToggle?(): void
}

/** A group heading that collapses its rows, 48 px high so it can be tapped (agreed on US-HL-07). */
export function FoldingListGroup({ label, count, chosen, open, onToggle }: FoldingGroupProps) {
  const content = (
    <>
      <span className="app-fold-label">{label}</span>
      {chosen > 0 && <span className="app-fold-chosen">{chosen} valgt</span>}
      <span>{count}</span>
    </>
  )
  return (
    <li className="app-fold-item" role="presentation">
      {onToggle ? (
        <button
          type="button"
          className="hv-list-group app-fold"
          aria-expanded={open}
          onClick={onToggle}
        >
          <Icon icon={open ? ChevronDown : ChevronRight} />
          {content}
        </button>
      ) : (
        <div className="hv-list-group app-fold">{content}</div>
      )}
    </li>
  )
}
