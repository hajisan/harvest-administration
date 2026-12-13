import { useId, type ReactNode } from 'react'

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

/** A group heading in a list, e.g. a category, with the number of rows in it. */
export function ListGroup({ label, count }: { label: string; count: number }) {
  return (
    // Presentation, so the heading is read as text and the rows stay the only list items.
    <li className="hv-list-group" role="presentation">
      {label} <span>{count}</span>
    </li>
  )
}
