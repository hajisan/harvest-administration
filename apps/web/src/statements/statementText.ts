import { amountLabel } from '../orders/orderText'
import { statementMonthLabel } from '../weeks/dateText'
import type { StatementFailure, StatementLine } from './statementsApi'

/** A month on Månedsopgørelse. */
export interface StatementMonth {
  year: number
  month: number
}

/** "2026-03", the month as the API takes it. */
export function isoMonth({ year, month }: StatementMonth): string {
  return `${year}-${String(month).padStart(2, '0')}`
}

/** The month `steps` months later, or earlier with a negative number. */
export function shiftMonth({ year, month }: StatementMonth, steps: number): StatementMonth {
  const index = year * 12 + (month - 1) + steps
  return { year: Math.floor(index / 12), month: (index % 12) + 1 }
}

/** Whether `a` comes before `b`. */
export function isBefore(a: StatementMonth, b: StatementMonth): boolean {
  return a.year < b.year || (a.year === b.year && a.month < b.month)
}

/** The month's first and last day as ISO dates. */
export function monthDays({ year, month }: StatementMonth): { from: string; to: string } {
  const last = new Date(Date.UTC(year, month, 0)).getUTCDate()
  const prefix = isoMonth({ year, month })
  return { from: `${prefix}-01`, to: `${prefix}-${String(last).padStart(2, '0')}` }
}

/** "Restaurant B, november 2026": a document always has the year (docs/design/ui-text.md). */
export function statementTitle(customerName: string, { year, month }: StatementMonth): string {
  return `${customerName}, ${statementMonthLabel(year, month, false)}`
}

/** The price column: "120,00 kr.", «Gratis» for weighings marked free, «–» when it is missing. */
export function priceCell(line: Pick<StatementLine, 'priceStatus' | 'pricePerKg'>): string {
  if (line.priceStatus === 'FREE') return 'Gratis'
  if (line.priceStatus === 'MISSING' || line.pricePerKg === undefined) return '–'
  return amountLabel(Number(line.pricePerKg))
}

/** The amount column: "3.480,00 kr.", "0,00 kr." for free weighings, «–» when the price is missing. */
export function amountCell(line: Pick<StatementLine, 'priceStatus' | 'amount'>): string {
  return line.priceStatus === 'MISSING' ? '–' : amountLabel(Number(line.amount))
}

/** When the statement cannot be shown. `session-ended` never shows here: the app goes to login. */
export const statementFailureText: Record<Exclude<StatementFailure, 'session-ended'>, string> = {
  invalid: 'Månedsopgørelsen kunne ikke hentes. Vælg måneden igen.',
  'not-found': 'Kunden findes ikke længere. Vælg en anden kunde.',
  forbidden: 'Kun administratorer kan se månedsopgørelsen.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
  'not-invoiced': 'Kunden faktureres ikke og har ingen månedsopgørelse.',
}
