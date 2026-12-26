import { Tag } from 'lucide-react'
import { StatusBadge } from '../ui/StatusBadge'

/** «Mangler pris» on a weighing, before and after it is saved (PricePanel in the design system). */
export function MissingPriceBadge() {
  return (
    <StatusBadge tone="warn" icon={Tag}>
      Mangler pris
    </StatusBadge>
  )
}
