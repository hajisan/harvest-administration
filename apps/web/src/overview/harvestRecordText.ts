import type { CommonFailure } from '../api/attempt'
import { gramsLabel } from '../weighing/weighingText'
import { addDays, isoDay, isoWeekOf, parseIsoDay, weekdayIndex } from '../weeks/weeks'
import type { HarvestRecord, HarvestRecordCrop } from './harvestRecordApi'
import type { Period } from './periods'

/** One day column of a week section. */
export interface DayColumn {
  day: string
  /** False for the days of the week before or after the period, which have no weighings. */
  inPeriod: boolean
}

/**
 * The day columns of the week starting on `monday`: Monday to Saturday as in the farm's weekly
 * tabs, and Sunday too when the record has a Sunday weighing anywhere, so every row adds up to its
 * total and all sections have the same columns.
 */
export function dayColumns(
  monday: string,
  from: string,
  to: string,
  withSunday: boolean,
): DayColumn[] {
  const first = parseIsoDay(monday)
  const count = withSunday ? 7 : 6
  return Array.from({ length: count }, (_, index) => {
    const day = isoDay(addDays(first, index))
    return { day, inPeriod: from <= day && day <= to }
  })
}

/** Whether any weighing in the record is on a Sunday. */
export function hasSundayWeighing(record: HarvestRecord): boolean {
  return record.sections.some((section) =>
    section.categories.some((category) =>
      category.crops.some((crop) =>
        crop.days.some((day) => weekdayIndex(parseIsoDay(day.day)) === 6),
      ),
    ),
  )
}

/** "1.250 g" for a day with weighings, "–" for one without (docs/design/ui-text.md). */
export function dayGramsText(crop: HarvestRecordCrop, day: string): string {
  const weighed = crop.days.find((entry) => entry.day === day)
  return weighed ? gramsLabel(weighed.netGrams) : '–'
}

/** "Restaurant A, uge 10": a section's title, like the statement's «Restaurant A, november 2026». */
export function sectionTitle(customerName: string, week: number): string {
  return `${customerName}, uge ${week}`
}

/**
 * The name the record is saved under as PDF: "Høstopgørelse 2026", "Høstopgørelse 2026-12",
 * "Høstopgørelse 2026 uge 50" and "Høstopgørelse 2026-03-01 til 2026-06-15".
 */
export function recordFileTitle({ kind, from, to }: Period): string {
  if (kind === 'year') return `Høstopgørelse ${from.year}`
  if (kind === 'month') return `Høstopgørelse ${isoDay(from).slice(0, 7)}`
  if (kind === 'week') {
    const { weekYear, week } = isoWeekOf(from)
    return `Høstopgørelse ${weekYear} uge ${week}`
  }
  return `Høstopgørelse ${isoDay(from)} til ${isoDay(to)}`
}

/** When the record cannot be fetched. `session-ended` never shows here: the app goes to login. */
export const harvestRecordFailureText: Record<Exclude<CommonFailure, 'session-ended'>, string> = {
  invalid: 'Høstopgørelsen kunne ikke hentes. Vælg perioden igen.',
  'not-found': 'Høstopgørelsen kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun administratorer kan se høstopgørelsen.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
