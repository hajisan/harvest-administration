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

/** The kitchen's price per kg on the delivery day, given as an ISO date, or undefined when it has none. */
export function priceOnDay(crop: Pick<OrderCrop, 'prices'>, day: string): number | undefined {
  return crop.prices.find((price) => price.date === day)?.pricePerKg
}

/**
 * The price per kg the crop's row shows: the kitchen's price when it is the same on every order day
 * of the week, else undefined. The panel and the phone's sheet always show the delivery day's
 * price (US-PR-02).
 */
export function weekPrice(crop: Pick<OrderCrop, 'prices'>): number | undefined {
  const first = crop.prices[0]?.pricePerKg
  if (first === undefined) return undefined
  return crop.prices.every((price) => price.pricePerKg === first) ? first : undefined
}

/**
 * The busy bar's sentence for screen readers: "8 afgrøder at høste for begge køkkener", with ", en
 * travl dag" from 10, so the colour is never the only sign (US-BE-02 AC3).
 */
export function toHarvestSentence(toHarvest: number, busy: boolean): string {
  const crops = toHarvest === 1 ? 'afgrøde' : 'afgrøder'
  return `${toHarvest} ${crops} at høste for begge køkkener${busy ? ', en travl dag' : ''}`
}
