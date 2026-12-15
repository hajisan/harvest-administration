import { ChevronRight } from 'lucide-react'
import { useId } from 'react'
import type { TaggedCustomer } from '../customers/tagColours'
import { CustomerLetter } from './CustomerTag'
import { Icon } from './Icon'
import { Popover } from './Popover'

/** One crop in the list: "Squash, 2 vejninger", with a line per weighing. */
export interface MissingPriceItem {
  key: string
  title: string
  weighings: { key: string; customer: TaggedCustomer | undefined; text: string }[]
}

interface Props {
  items: MissingPriceItem[]
  anchor: HTMLElement | null
  isPhone: boolean
  onChoose(key: string): void
  onClose(): void
}

/**
 * The weighings missing a price, grouped by crop, opened from «Sæt pris» in the banner (the list
 * in PricePanel in the design system, US-VE-03 AC1). A tap on a crop opens the price for it.
 */
export function MissingPriceList({ items, anchor, isPhone, onChoose, onClose }: Props) {
  const titleId = useId()
  return (
    <Popover
      anchor={anchor}
      labelledBy={titleId}
      isPhone={isPhone}
      className="hv-missing"
      sheetClassName="app-missing-sheet"
      onClose={onClose}
    >
      <b id={titleId} className="app-missing-title">
        Mangler pris
      </b>
      {items.map((item) => (
        <button
          key={item.key}
          type="button"
          className="hv-missing-item"
          onClick={() => onChoose(item.key)}
        >
          <span className="app-missing-text">
            <b className="app-missing-crop">{item.title}</b>
            {item.weighings.map((weighing) => (
              <span key={weighing.key} className="app-missing-line">
                {/* The name is in the text, so the disc is only for the eye. */}
                <span aria-hidden="true">
                  <CustomerLetter customer={weighing.customer} />
                </span>
                {weighing.text}
              </span>
            ))}
          </span>
          <Icon icon={ChevronRight} />
        </button>
      ))}
    </Popover>
  )
}
