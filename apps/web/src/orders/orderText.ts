import type { Container } from '../containers/containersApi'
import { fractionLabel, type Fraction } from '../containers/fractions'
import type { Crop } from '../crops/cropsApi'
import { containerInText } from '../harvestplans/planText'
import { isBelowZero, negated, type Quantity } from './leftToOrder'
import type { OrderCrop } from './ordersApi'

const amountFormat = new Intl.NumberFormat('da-DK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/** "374,60 kr." (docs/design/ui-text.md). */
export function amountLabel(amount: number): string {
  return `${amountFormat.format(amount)} kr.`
}

/** "2 × kasse", or "–" when the container is unknown. */
export function quantityText(
  quantity: Quantity,
  containers: ReadonlyMap<string, Container>,
): string {
  const container = containers.get(quantity.containerId)
  return container ? `${quantity.containerCount} × ${containerInText(container)}` : '–'
}

/**
 * The crop's containers in one line, the plan's container first: "Kasse, halv kasse, lav kasse".
 * "–" when the crop has none.
 */
export function containersText(
  crop: Pick<Crop, 'containerIds'>,
  planContainerId: string | undefined,
  containers: ReadonlyMap<string, Container>,
): string {
  const ids = planContainerId
    ? [planContainerId, ...crop.containerIds.filter((id) => id !== planContainerId)]
    : crop.containerIds
  const names = ids.flatMap((id) => {
    const container = containers.get(id)
    return container ? [containerInText(container)] : []
  })
  if (names.length === 0) return '–'
  const text = names.join(', ')
  return text.charAt(0).toLocaleUpperCase('da') + text.slice(1)
}

/** What is left to order in the week, or how much the kitchens are over the plan. */
export interface LeftText {
  text: string
  over: boolean
}

/**
 * On the crop's row: "½ af 8 tilbage", or "1 kasse over" when the kitchens have ordered more than
 * the plan (decided on US-BE-01). Null when the plan has no quantity.
 */
export function leftOnRow(
  crop: Pick<OrderCrop, 'planContainerCount' | 'planContainerId'>,
  left: Fraction | undefined,
  containers: ReadonlyMap<string, Container>,
): LeftText | null {
  if (!left || crop.planContainerCount === undefined || !crop.planContainerId) return null
  if (!isBelowZero(left)) {
    return { text: `${fractionLabel(left)} af ${crop.planContainerCount} tilbage`, over: false }
  }
  const container = containers.get(crop.planContainerId)
  const unit = container ? ` ${containerInText(container)}` : ''
  return { text: `${fractionLabel(negated(left))}${unit} over`, over: true }
}

/** In the panel, after the day: "½ af 8 tilbage" or "1½ over planen". */
export function leftInPanel(
  crop: Pick<OrderCrop, 'planContainerCount'>,
  left: Fraction | undefined,
): LeftText | null {
  if (!left || crop.planContainerCount === undefined) return null
  if (!isBelowZero(left)) {
    return { text: `${fractionLabel(left)} af ${crop.planContainerCount} tilbage`, over: false }
  }
  return { text: `${fractionLabel(negated(left))} over planen`, over: true }
}
