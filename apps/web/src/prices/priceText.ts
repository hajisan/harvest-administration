import { dateLabel, dateRangeLabel } from '../weeks/dateText'
import { today, type Day } from '../weeks/weeks'
import type { CropPrice } from './pricesApi'

/** The API's limit: numeric(10, 2), above 0. */
const PRICE_PATTERN = /^\d{1,8}(?:[.,]\d{1,2})?$/

const wholeFormat = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 })
const amountFormat = new Intl.NumberFormat('da-DK', {
  minimumFractionDigits: 2,
  maximumFractionDigits: 2,
})

/**
 * A price per kg as typed on a Danish keyboard, "12,50" or "12.50", or null if it is not an
 * amount above 0 with at most two decimals. Thousand separators are not accepted, so "1.250" is
 * never read as 1250.
 */
export function parsePrice(text: string): number | null {
  const trimmed = text.trim()
  if (!PRICE_PATTERN.test(trimmed)) return null
  const price = Number(trimmed.replace(',', '.'))
  return price > 0 ? price : null
}

/** "125 kr. pr. kg" for a whole amount, "12,50 kr. pr. kg" with øre (docs/design/ui-text.md). */
export function priceLabel(pricePerKg: number): string {
  const format = Number.isInteger(pricePerKg) ? wholeFormat : amountFormat
  return `${format.format(pricePerKg)} kr. pr. kg`
}

/** A price as typed into the field: "12,5" and "100", without thousand separators. */
export function priceInput(pricePerKg: number): string {
  return String(pricePerKg).replace('.', ',')
}

/**
 * "Uge 20–29", or "Fra uge 20" when the price has no end yet. The year is in the dates, which
 * write it when it is not the current one.
 */
export function weeksLabel(price: CropPrice): string {
  if (price.toWeek === undefined) return `Fra uge ${price.fromWeek}`
  return `Uge ${price.fromWeek}–${price.toWeek}`
}

/** "11. maj – 19. jul.", or "Fra 20. jul." when the price has no end yet. */
export function datesLabel(price: CropPrice, current: Day = today()): string {
  if (!price.validTo) return `Fra ${dateLabel(price.validFrom, current)}`
  return dateRangeLabel(price.validFrom, price.validTo, current)
}

/** "fra uge 20", or "fra uge 2 i 2027" when the price starts in another year. */
export function fromWeekInSentence(price: CropPrice, current: Day = today()): string {
  const week = `fra uge ${price.fromWeek}`
  return price.fromYear === current.year ? week : `${week} i ${price.fromYear}`
}

/** The price valid on the day, given as an ISO date. At most one, because periods never overlap. */
export function priceOn<P extends CropPrice>(prices: readonly P[], isoDay: string): P | undefined {
  return prices.find(
    (price) =>
      price.validFrom <= isoDay && (price.validTo === undefined || isoDay <= price.validTo),
  )
}

/** Today as an ISO date in the local time zone. */
export function todayIso(now = new Date()): string {
  const month = String(now.getMonth() + 1).padStart(2, '0')
  const day = String(now.getDate()).padStart(2, '0')
  return `${now.getFullYear()}-${month}-${day}`
}
