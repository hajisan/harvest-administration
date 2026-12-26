import { ChevronRight } from 'lucide-react'
import { useId, type ReactNode } from 'react'
import { Icon } from '../ui/Icon'

interface Props {
  /** The time the weighing was made, before the text, with «venter» under it until it is sent. */
  leading: ReactNode
  /** Line 1: the crop. */
  title: string
  /** Line 2: the customer, the containers and «Mangler pris», which may be a button of its own. */
  sub: ReactNode
  /** The net weight on the right. */
  end: ReactNode
  /** What the row opens, for screen readers: «Ret spinat til Restaurant A, vejet 10.41». */
  openLabel: string
  selected: boolean
  onOpen(): void
}

/**
 * A weighing under «Vejet i dag» (ListRow in the design system) that opens to be corrected or
 * deleted, shown by the chevron (US-VE-02). The whole row is the open button, laid over the row, so
 * «Mangler pris» on line 2 can stay a button of its own without one button inside another.
 */
export function WeighedRow({ leading, title, sub, end, openLabel, selected, onOpen }: Props) {
  const titleId = useId()
  return (
    <li aria-labelledby={titleId}>
      <div className="hv-row app-weighed-row" data-current={selected ? 'true' : undefined}>
        <button
          type="button"
          className="app-weighed-open"
          aria-label={openLabel}
          aria-current={selected ? 'true' : undefined}
          onClick={onOpen}
        />
        {leading}
        <span className="hv-row-main">
          <span id={titleId} className="hv-row-title">
            {title}
          </span>
          {sub}
        </span>
        <span className="hv-row-end">{end}</span>
        <Icon icon={ChevronRight} />
      </div>
    </li>
  )
}
