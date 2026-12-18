import { daysOfWeek, parseIsoDay, today, weekdayIndex, type Day } from './weeks'

/*
 * Dates and weeks as the UI writes them (docs/design/ui-text.md): "Tir. 8. dec.", "Uge 50",
 * "7–13. dec.", "30. nov. – 6. dec." and "2026/27". The year is only written when it is not the
 * current year. Every function takes the current day so tests do not depend on the clock.
 */

const WEEKDAYS = ['man.', 'tir.', 'ons.', 'tor.', 'fre.', 'lør.', 'søn.']
const WEEKDAY_NAMES = ['mandag', 'tirsdag', 'onsdag', 'torsdag', 'fredag', 'lørdag', 'søndag']
const MONTH_NAMES = [
  'januar',
  'februar',
  'marts',
  'april',
  'maj',
  'juni',
  'juli',
  'august',
  'september',
  'oktober',
  'november',
  'december',
]
const MONTHS = [
  'jan.',
  'feb.',
  'mar.',
  'apr.',
  'maj',
  'jun.',
  'jul.',
  'aug.',
  'sep.',
  'okt.',
  'nov.',
  'dec.',
]

/** Danish time, where the farm is, so a weighing shows the time on the scale's wall clock. */
const clockFormat = new Intl.DateTimeFormat('da-DK', {
  hour: '2-digit',
  minute: '2-digit',
  timeZone: 'Europe/Copenhagen',
})

/** "10.41": the time of a moment from the API, e.g. when a weighing was saved. */
export function timeLabel(instant: string): string {
  return clockFormat.format(new Date(instant))
}

/** A day given as a `Day` or an ISO date from the API. */
export type DayInput = Day | string

/** "8. dec.", or "8. dec. 2025" in another year. */
export function dateLabel(input: DayInput, current: Day = today()): string {
  const day = toDay(input)
  return withYear(dayAndMonth(day), day.year, current)
}

/** "Tir. 8. dec." at the start of a heading. */
export function dayLabel(input: DayInput, current: Day = today()): string {
  return capitalise(dayInSentence(input, current))
}

/** "tir. 8. dec." inside a sentence: "Bekræftet fre. 4. dec.". */
export function dayInSentence(input: DayInput, current: Day = today()): string {
  const day = toDay(input)
  return `${WEEKDAYS[weekdayIndex(day)]} ${dateLabel(day, current)}`
}

/** "Tir." over the day of the month, as on a day's card in Bestilling on a phone. */
export function weekdayLabel(input: DayInput): string {
  return capitalise(WEEKDAYS[weekdayIndex(toDay(input))])
}

/** "Tir. 8." in a column heading of a week, where the month is in the page header. */
export function weekdayAndDateLabel(input: DayInput): string {
  return `${weekdayLabel(input)} ${toDay(input).day}.`
}

/** "torsdag" when the weekday stands alone in a sentence: "Tilføj til torsdag". */
export function weekdayName(input: DayInput): string {
  return WEEKDAY_NAMES[weekdayIndex(toDay(input))]
}

/** "Uge 50". */
export function weekLabel(week: number): string {
  return `Uge ${week}`
}

/**
 * "7–13. dec." within a month, "30. nov. – 6. dec." across months. A year that is not the current
 * one is written once at the end when both days are in it, otherwise after each day it belongs to.
 */
export function dateRangeLabel(
  fromInput: DayInput,
  toInput: DayInput,
  current: Day = today(),
): string {
  const from = toDay(fromInput)
  const to = toDay(toInput)
  if (from.year !== to.year) return `${dateLabel(from, current)} – ${dateLabel(to, current)}`
  const days =
    from.month === to.month
      ? `${from.day}–${dayAndMonth(to)}`
      : `${dayAndMonth(from)} – ${dayAndMonth(to)}`
  return withYear(days, to.year, current)
}

/** The days of an ISO week: "7–13. dec." or "30. nov. – 6. dec.". */
export function weekDatesLabel(weekYear: number, week: number, current: Day = today()): string {
  const { monday, sunday } = daysOfWeek(weekYear, week)
  return dateRangeLabel(monday, sunday, current)
}

/** "2026", or "2026/27" for a period over the new year, such as a winter season. */
export function yearsLabel(fromInput: DayInput, toInput: DayInput): string {
  const fromYear = toDay(fromInput).year
  const toYear = toDay(toInput).year
  if (fromYear === toYear) return String(fromYear)
  return `${fromYear}/${String(toYear).slice(-2)}`
}

/** "December" in a heading, or "November 2025" in another year. */
export function monthLabel(year: number, month: number, current: Day = today()): string {
  return withYear(capitalise(MONTH_NAMES[month - 1]), year, current)
}

/**
 * "November 2026" next to the arrows on Månedsopgørelse, and "november 2026" in its title: a
 * document always has the year (docs/design/ui-text.md).
 */
export function statementMonthLabel(year: number, month: number, capitalised = true): string {
  const text = `${MONTH_NAMES[month - 1]} ${year}`
  return capitalised ? capitalise(text) : text
}

/**
 * "18. dec. 2026": a day on a document such as the harvest record, which always has the year
 * (docs/design/ui-text.md).
 */
export function documentDateLabel(input: DayInput): string {
  const day = toDay(input)
  return `${dayAndMonth(day)} ${day.year}`
}

/**
 * "1. jan. – 31. dec. 2026", "4–10. mar. 2030" or "28. dec. 2026 – 3. jan. 2027": a period on a
 * document, always with the year.
 */
export function documentRangeLabel(fromInput: DayInput, toInput: DayInput): string {
  return dateRangeLabel(fromInput, toInput, NO_CURRENT_YEAR)
}

/** A "current" day in no real year, so every date is written with its year. */
const NO_CURRENT_YEAR: Day = { year: 0, month: 1, day: 1 }

/**
 * A period that is still running, up to and including today: "December, til og med 15. dec.",
 * "Uge 51, til og med 15. dec.", "2026, til og med 15. dec.".
 */
export function throughLabel(period: string, through: DayInput, current: Day = today()): string {
  return `${period}, til og med ${dateLabel(through, current)}`
}

function dayAndMonth(day: Day): string {
  return `${day.day}. ${MONTHS[day.month - 1]}`
}

function withYear(text: string, year: number, current: Day): string {
  return year === current.year ? text : `${text} ${year}`
}

function capitalise(text: string): string {
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function toDay(input: DayInput): Day {
  return typeof input === 'string' ? parseIsoDay(input) : input
}
