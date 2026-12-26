import type { CommonFailure } from '../api/attempt'
import {
  dateLabel,
  dateRangeLabel,
  monthLabel,
  throughLabel,
  weekDatesLabel,
  weekLabel,
} from '../weeks/dateText'
import { isoWeekOf, type Day } from '../weeks/weeks'
import type { ChosenPeriod, Period } from './periods'
import { includesDay } from './periods'

const kgFormat = new Intl.NumberFormat('da-DK', {
  minimumFractionDigits: 1,
  maximumFractionDigits: 1,
})

/** "12,4 kg": totals in Overblik with one decimal, as in KpiTile in the design system. */
export function kgLabel(grams: number): string {
  return `${kgFormat.format(grams / 1000)} kg`
}

/** The period as a heading next to the arrows, with the days dimmed after it when they help. */
export interface PeriodText {
  title: string
  dates?: string
}

/**
 * "December, til og med 15. dec." for the month that is still running, "November" for one that is
 * over, "Uge 50" with "7–13. dec.", "2025", and "1. mar. – 15. jun." for a chosen period.
 */
export function periodText(period: Period, current: Day): PeriodText {
  if (period.kind === 'chosen') return { title: dateRangeLabel(period.from, period.to, current) }
  const running = includesDay(period, current)
  if (period.kind === 'week') {
    const { weekYear, week } = isoWeekOf(period.from)
    return running
      ? { title: throughLabel(weekLabel(week), current, current) }
      : { title: weekLabel(week), dates: weekDatesLabel(weekYear, week, current) }
  }
  const name =
    period.kind === 'month'
      ? monthLabel(period.from.year, period.from.month, current)
      : String(period.from.year)
  return { title: running ? throughLabel(name, current, current) : name }
}

/** The words in the arrows' labels: "Vis forrige måned", "Vis næste uge". */
export const periodNoun: Record<Exclude<Period['kind'], 'chosen'>, string> = {
  week: 'uge',
  month: 'måned',
  year: 'år',
}

/** What the totals card says under the amount. */
interface CardTotals {
  netGrams: number
  missingPriceGrams: number
}

/**
 * "12,4 kg", "9,8 kg, heraf 1,3 kg mangler pris", "3,1 kg, faktureres ikke". Weighings missing a
 * price are in the kg, but not in the kr. above.
 */
export function kgText(totals: CardTotals, invoiced = true): string {
  const parts = [kgLabel(totals.netGrams)]
  if (totals.missingPriceGrams > 0) {
    parts.push(`heraf ${kgLabel(totals.missingPriceGrams)} mangler pris`)
  }
  if (!invoiced) parts.push('faktureres ikke')
  return parts.join(', ')
}

/** Field errors for «Fra» and «Til»: they say what to choose (docs/design/ui-text.md). */
export function chosenPeriodError(result: ChosenPeriod, current: Day): string | null {
  if (result.ok) return null
  if (result.reason === 'empty') return 'Vælg en dato.'
  return `Vælg en dato fra ${dateLabel(result.from, current)} eller senere.`
}

/** When the totals cannot be fetched. `session-ended` never shows here: the app goes to login. */
export const totalsFailureText: Record<Exclude<CommonFailure, 'session-ended'>, string> = {
  invalid: 'Tallene for perioden kunne ikke hentes. Vælg perioden igen.',
  'not-found': 'Tallene for perioden kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun administratorer kan se overblikket.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

/** When the crops or categories for the table cannot be fetched. The cards above still show. */
export const cropsFailureText: Record<Exclude<CommonFailure, 'session-ended'>, string> = {
  invalid: 'Afgrøderne kunne ikke hentes. Genindlæs siden.',
  'not-found': 'Afgrøderne kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Afgrøderne kunne ikke hentes. Genindlæs siden.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
