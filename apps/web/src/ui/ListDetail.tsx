import { ChevronLeft } from 'lucide-react'
import type { ReactNode } from 'react'
import { IconButton } from './IconButton'

interface Props {
  /** Names the list for screen readers: "Afgrøder". */
  listLabel: string
  /** Over the list and fixed there: search, filters. */
  listTop?: ReactNode
  list: ReactNode
  /** The chosen thing, a form for a new one, or null when nothing is chosen. */
  detail: ReactNode | null
  /** Shown next to the list on an iPad while nothing is chosen. */
  hint: string
  /** "Alle afgrøder": the back button's label on a phone. */
  backLabel: string
  onBack(): void
}

/**
 * List and detail side by side on an iPad (the list is `list-pane` wide), one at a time below
 * 900 px with a back button over the detail (Layout in the design system). Both are rendered and
 * CSS hides one on a phone, so the page keeps its state when the screen turns.
 */
export function ListDetail({ listLabel, listTop, list, detail, hint, backLabel, onBack }: Props) {
  return (
    <div className="app-split" data-chosen={detail ? 'true' : 'false'}>
      <section className="app-split-list" aria-label={listLabel}>
        {listTop}
        {list}
      </section>
      {detail ? (
        <div className="app-split-detail">
          <IconButton
            icon={ChevronLeft}
            aria-label={backLabel}
            className="app-split-back"
            onClick={onBack}
          />
          {detail}
        </div>
      ) : (
        <p className="app-split-hint">{hint}</p>
      )}
    </div>
  )
}
