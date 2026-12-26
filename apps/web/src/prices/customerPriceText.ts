import type { CustomerPrice } from './customerPricesApi'
import type { Day } from '../weeks/weeks'
import { fromWeekInSentence, priceLabel, priceOn } from './priceText'
import type { CropPrice } from './pricesApi'

/**
 * The note on a crop's row in the price list when customers have their own price today, after the
 * weeks of the price for every customer: "egen pris for Gårdbutik" or "egen pris for 2 kunder".
 * Empty when no customer has one, so only the exception is shown.
 */
export function ownPricesNote(customerNames: readonly string[]): string {
  if (customerNames.length === 0) return ''
  if (customerNames.length === 1) return `egen pris for ${customerNames[0]}`
  return `egen pris for ${customerNames.length} kunder`
}

/**
 * The ISO year of the last week of a customer price. The last week is typed without a year: a week
 * before the first week is in the year after, so «Fra uge 50» and «Til uge 2» crosses the new year.
 */
export function lastWeekYear(fromYear: number, fromWeek: number, toWeek: number): number {
  return toWeek < fromWeek ? fromYear + 1 : fromYear
}

/**
 * The price per kg valid for the customer on the day, given as an ISO date: the customer's own
 * price if it has one, else the price for every customer (US-PR-03). The API applies the same rule.
 */
export function validPricePerKg(
  defaultPrices: readonly CropPrice[],
  customerPrices: readonly CustomerPrice[],
  customerId: string,
  isoDay: string,
): number | undefined {
  const own = priceOn(
    customerPrices.filter((price) => price.customerId === customerId),
    isoDay,
  )
  return (own ?? priceOn(defaultPrices, isoDay))?.pricePerKg
}

/**
 * «Prisen for spinat til Restaurant B er gemt: 120 kr. pr. kg fra uge 20», with «til og med uge 25»
 * when the price has a last week of its own (docs/design/ui-text.md).
 */
export function customerPriceSavedText(
  cropName: string,
  customerName: string,
  price: CustomerPrice,
  current: Day,
): string {
  const until = price.toWeek === undefined ? '' : ` til og med uge ${price.toWeek}`
  return `Prisen for ${cropName} til ${customerName} er gemt: ${priceLabel(price.pricePerKg)} ${fromWeekInSentence(price, current)}${until}`
}

/** A 409 when a customer price is created: the customer already has a price in the period. */
export function overlapForCustomerText(customerName: string): string {
  return `${customerName} har allerede en pris for afgrøden i perioden. Ret eller slet den pris, før du sætter en ny.`
}
