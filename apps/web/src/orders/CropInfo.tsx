import { MessageSquareText, TriangleAlert } from 'lucide-react'
import { statusLook } from '../harvestplans/planText'
import { priceLabel } from '../prices/priceText'
import { IconButton } from '../ui/IconButton'
import { StatusBadge } from '../ui/StatusBadge'
import { leftOnRow, containersText, weekPrice } from './orderText'
import { nameOf, type MasterData } from './orderModel'
import type { OrderCrop } from './ordersApi'

/** The statuses that deviate and get a badge. "I sæson" is the normal and gets none. */
export function StatusMark({ crop }: { crop: OrderCrop }) {
  if (crop.status === 'IN_SEASON') return null
  const look = statusLook[crop.status]
  return (
    <StatusBadge tone={look.tone} icon={look.icon}>
      {look.label}
    </StatusBadge>
  )
}

/**
 * "Kasse, halv kasse, lav kasse" with the kitchen's price per kg after it, when the crop can be
 * ordered and the price is the same all week. A crop without a price shows none (US-PR-02).
 */
export function ContainersAndPrice({
  crop,
  master,
  withPrice = true,
}: {
  crop: OrderCrop
  master: MasterData
  /** The phone's day list leaves the price to the panel, as on the board. */
  withPrice?: boolean
}) {
  const known = master.crops.get(crop.cropId)
  const price = withPrice && crop.orderable ? weekPrice(crop) : undefined
  return (
    <span className="hv-row-sub app-order-crop-sub">
      {known ? containersText(known, crop.planContainerId, master.containers) : '–'}
      {price !== undefined && <span className="app-order-price">{priceLabel(price)}</span>}
    </span>
  )
}

/**
 * "½ af 8 tilbage" for both kitchens together (AC10), or "1 kasse over" as a warning badge when
 * more is ordered than the plan (AC3). Nothing for a crop that cannot be ordered or has no quantity.
 */
export function LeftMark({ crop, master }: { crop: OrderCrop; master: MasterData }) {
  if (!crop.orderable) return null
  const left = leftOnRow(crop, crop.left, master.containers)
  if (!left) return null
  if (left.over) {
    return (
      <StatusBadge tone="warn" icon={TriangleAlert}>
        {left.text}
      </StatusBadge>
    )
  }
  return <span className="hv-row-sub app-order-crop-left">{left.text}</span>
}

/** The gardeners' note to the kitchens on the plan (US-HL-02 AC6), opened from the crop. */
export function NoteButton({
  crop,
  master,
  onOpen,
}: {
  crop: OrderCrop
  master: MasterData
  onOpen(crop: OrderCrop): void
}) {
  if (!crop.note) return null
  return (
    <IconButton
      quiet
      icon={MessageSquareText}
      aria-label={`Note fra gartnerne om ${nameOf(crop, master)}`}
      onClick={() => onOpen(crop)}
    />
  )
}
