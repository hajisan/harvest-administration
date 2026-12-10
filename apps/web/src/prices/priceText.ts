import { formatDate } from '../seasons/seasonText'
import type { CropPrice } from './pricesApi'

/** The API's limit: numeric(10, 2), above 0. */
const PRICE_PATTERN = /^\d{1,8}(?:[.,]\d{1,2})?$/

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

/** "100,00 kr./kg". */
export function priceLabel(pricePerKg: number): string {
  return `${amountFormat.format(pricePerKg)} kr./kg`
}

/** "Uge 20, 2026 – uge 29, 2026", or "Fra uge 20, 2026" when the price has no end yet. */
export function weeksLabel(price: CropPrice): string {
  const from = `uge ${price.fromWeek}, ${price.fromYear}`
  if (price.toWeek === undefined || price.toYear === undefined) return `Fra ${from}`
  return `Uge ${price.fromWeek}, ${price.fromYear} – uge ${price.toWeek}, ${price.toYear}`
}

/** "11. maj 2026 – 19. jul. 2026", or "11. maj 2026 – indtil videre". */
export function datesLabel(price: CropPrice): string {
  const to = price.validTo ? formatDate(price.validTo) : 'indtil videre'
  return `${formatDate(price.validFrom)} – ${to}`
}

/** The price valid on the day, given as an ISO date. At most one, because periods never overlap. */
export function priceOn(prices: CropPrice[], isoDay: string): CropPrice | undefined {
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
