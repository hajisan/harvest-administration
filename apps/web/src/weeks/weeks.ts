export const FIRST_WEEK = 1
export const LAST_WEEK = 53

/** Expected weeks as entered: both empty, or both a whole ISO week. */
export type WeeksResult =
  | { ok: true; fromWeek?: number; toWeek?: number }
  | { ok: false; reason: 'weeks-pair' | 'weeks-range' }

/**
 * Reads the two week fields. Both empty means no expected weeks. The to-week may be lower than the
 * from-week, because a season can span the year boundary.
 */
export function parseWeeks(from: string, to: string): WeeksResult {
  const fromText = from.trim()
  const toText = to.trim()
  if (!fromText && !toText) return { ok: true }
  if (!fromText || !toText) return { ok: false, reason: 'weeks-pair' }
  const fromWeek = parseWeek(fromText)
  const toWeek = parseWeek(toText)
  if (fromWeek === null || toWeek === null) return { ok: false, reason: 'weeks-range' }
  return { ok: true, fromWeek, toWeek }
}

/** A whole ISO week from 1 to 53, or null. */
export function parseWeek(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const week = Number(trimmed)
  return week >= FIRST_WEEK && week <= LAST_WEEK ? week : null
}

/** A calendar day without a time, so a time zone can never move it to the day before. */
export interface Day {
  year: number
  /** 1–12. */
  month: number
  day: number
}

/** "2026-12-08" as a day. */
export function parseIsoDay(isoDay: string): Day {
  const [year, month, day] = isoDay.split('-').map(Number)
  return { year, month, day }
}

/** A day as the API writes it: "2026-12-08". */
export function isoDay({ year, month, day }: Day): string {
  return `${year}-${String(month).padStart(2, '0')}-${String(day).padStart(2, '0')}`
}

/** Today in the local time zone. */
export function today(now = new Date()): Day {
  return { year: now.getFullYear(), month: now.getMonth() + 1, day: now.getDate() }
}

/** 0 for Monday to 6 for Sunday: the ISO week starts on Monday. */
export function weekdayIndex(day: Day): number {
  return (utc(day).getUTCDay() + 6) % 7
}

/** The ISO 8601 week of a day, with the year the week belongs to (29 Dec 2025 is week 1 of 2026). */
export function isoWeekOf(day: Day): { weekYear: number; week: number } {
  // The Thursday of the day's week decides which year the week belongs to.
  const thursday = addDays(day, 3 - weekdayIndex(day))
  const week = Math.floor(daysBetween(mondayOfWeekOne(thursday.year), thursday) / 7) + 1
  return { weekYear: thursday.year, week }
}

/** Monday and Sunday of an ISO week. */
export function daysOfWeek(weekYear: number, week: number): { monday: Day; sunday: Day } {
  const monday = addDays(mondayOfWeekOne(weekYear), (week - 1) * 7)
  return { monday, sunday: addDays(monday, 6) }
}

/** Week 1 is the week with 4 January in it. */
function mondayOfWeekOne(weekYear: number): Day {
  const fourthOfJanuary: Day = { year: weekYear, month: 1, day: 4 }
  return addDays(fourthOfJanuary, -weekdayIndex(fourthOfJanuary))
}

/** The day a number of days before or after. */
export function addDays(day: Day, days: number): Day {
  const date = utc(day)
  date.setUTCDate(date.getUTCDate() + days)
  return { year: date.getUTCFullYear(), month: date.getUTCMonth() + 1, day: date.getUTCDate() }
}

function daysBetween(from: Day, to: Day): number {
  return Math.round((utc(to).getTime() - utc(from).getTime()) / 86_400_000)
}

function utc(day: Day): Date {
  return new Date(Date.UTC(day.year, day.month - 1, day.day))
}

/** The ISO week a number of weeks before or after, also across the new year. */
export function shiftWeek(
  weekYear: number,
  week: number,
  weeks: number,
): { weekYear: number; week: number } {
  return isoWeekOf(addDays(daysOfWeek(weekYear, week).monday, weeks * 7))
}

/** The last day of a month, 28 to 31. */
export function lastDayOfMonth(year: number, month: number): Day {
  return { year, month, day: new Date(Date.UTC(year, month, 0)).getUTCDate() }
}

/** Below 0 when `a` is before `b`, 0 on the same day, above 0 after it. */
export function compareDays(a: Day, b: Day): number {
  return daysBetween(b, a)
}
