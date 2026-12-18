import { amountLabel } from '../orders/orderText'
import type { UnweighedLineFailure, UnweighedLineSource } from './unweighedLinesApi'

/** The API's limit: numeric(10, 2), 0 or more. */
const UNIT_PRICE_PATTERN = /^\d{1,8}(?:[.,]\d{1,2})?$/

/** The API's limit on the quantity and the text. */
export const MAX_QUANTITY = 9_999
export const MAX_TEXT_LENGTH = 100

/**
 * A price per piece as typed on a Danish keyboard, "200", "12,50" or "12.50", in øre, or null if
 * it is not an amount of 0 or more with at most two decimals. Øre are whole numbers, so the amount
 * shown before saving is exact, as the API's is.
 */
export function parseUnitPriceOre(text: string): number | null {
  const trimmed = text.trim()
  if (!UNIT_PRICE_PATTERN.test(trimmed)) return null
  const [kroner, ore = ''] = trimmed.split(/[.,]/)
  return Number(kroner) * 100 + Number(ore.padEnd(2, '0'))
}

/** A price in øre as kroner for the API: 20050 is 200.5. */
export function oreToKroner(ore: number): number {
  return ore / 100
}

/** A price per piece as typed into the field: "200" and "12,5", without thousand separators. */
export function unitPriceInput(unitPrice: number): string {
  return String(unitPrice).replace('.', ',')
}

/** The line's amount, quantity times price per piece, from whole øre: "600,00 kr.". */
export function lineAmountLabel(quantity: number, unitPriceOre: number): string {
  return amountLabel((quantity * unitPriceOre) / 100)
}

/** "3 × 200,00 kr.": the quantity and the price per piece. */
export function quantityAndPrice(quantity: number, unitPrice: number): string {
  return `${quantity} × ${amountLabel(unitPrice)}`
}

/** Where the line was registered, under its text on the statement (US-MO-04 AC3). */
export const sourceText: Record<UnweighedLineSource, string> = {
  VEJNING: 'Fra Vejning',
  STATEMENT: 'Tilføjet på opgørelsen',
}

/** Why saving, changing or removing a line failed. `session-ended` goes to login instead. */
export const unweighedLineFailureText: Record<
  Exclude<UnweighedLineFailure, 'session-ended'>,
  string
> = {
  invalid: 'Linjen er ikke gemt. Tjek tekst, antal og pris pr. stk.',
  'not-found': 'Linjen eller kunden findes ikke længere.',
  forbidden: 'Du kan kun rette linjer fra i dag og i går, som er noteret i Vejning.',
  unavailable: 'Linjen er ikke gemt. Der er ingen forbindelse.',
  conflict: 'Linjen er ikke gemt. Kunden faktureres ikke eller er arkiveret.',
}
