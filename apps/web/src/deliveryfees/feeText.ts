import { amountLabel } from '../orders/orderText'
import { dateLabel } from '../weeks/dateText'
import { today, type Day } from '../weeks/weeks'
import type { DeliveryFeeRate } from './deliveryFeesApi'

/** The API's limit: numeric with six digits and two decimals, 0 or more. */
const AMOUNT_PATTERN = /^\d{1,6}(?:[.,]\d{1,2})?$/

/**
 * A delivery fee as typed on a Danish keyboard, "150" or "75,50", or null if it is not an amount
 * of 0 or more with at most two decimals. Thousand separators are not accepted.
 */
export function parseFeeAmount(text: string): number | null {
  const trimmed = text.trim()
  if (!AMOUNT_PATTERN.test(trimmed)) return null
  return Number(trimmed.replace(',', '.'))
}

/** The amount valid on an ISO day: the latest that starts on or before it (US-PR-07 AC1). */
export function rateOn(
  rates: readonly DeliveryFeeRate[],
  isoDay: string,
): DeliveryFeeRate | undefined {
  return rates.filter((rate) => rate.validFrom <= isoDay).at(-1)
}

/** "Fra 1. jan.: 80,00 kr. pr. levering". */
export function rateLabel(rate: DeliveryFeeRate, current: Day = today()): string {
  return `Fra ${dateLabel(rate.validFrom, current)}: ${perDelivery(rate.amount)}`
}

/** "80,00 kr. pr. levering". */
export function perDelivery(amount: number): string {
  return `${amountLabel(amount)} pr. levering`
}

/** «Restaurant B leveret af gartner», the switch in Vejning (the style guide's Switch). */
export function deliveredByGardener(customerName: string): string {
  return `${customerName} leveret af gartner`
}

/** The toast after the switch in Vejning. «noteret» is the style guide's, «fjernet» its opposite. */
export function deliveryToast(customerName: string, set: boolean): string {
  return `Levering til ${customerName} i dag er ${set ? 'noteret' : 'fjernet'}`
}
