import {
  addDays,
  compareDays,
  daysOfWeek,
  isoWeekOf,
  lastDayOfMonth,
  type Day,
} from '../weeks/weeks'

/** The periods Overblik can show: a week, a month, a year, or any first and last day. */
export type PeriodKind = 'week' | 'month' | 'year' | 'chosen'

/** A period from its first to its last day, both included. */
export interface Period {
  kind: PeriodKind
  from: Day
  to: Day
}

/** The week (ISO, Monday to Sunday), month or year that the day is in. */
export function periodContaining(kind: Exclude<PeriodKind, 'chosen'>, day: Day): Period {
  if (kind === 'week') {
    const { weekYear, week } = isoWeekOf(day)
    const { monday, sunday } = daysOfWeek(weekYear, week)
    return { kind, from: monday, to: sunday }
  }
  if (kind === 'month') {
    return {
      kind,
      from: { year: day.year, month: day.month, day: 1 },
      to: lastDayOfMonth(day.year, day.month),
    }
  }
  return {
    kind,
    from: { year: day.year, month: 1, day: 1 },
    to: { year: day.year, month: 12, day: 31 },
  }
}

/** The week, month or year a number of steps before or after. A chosen period does not move. */
export function shiftPeriod(period: Period, steps: number): Period {
  if (period.kind === 'chosen') return period
  if (period.kind === 'week') return periodContaining('week', addDays(period.from, steps * 7))
  if (period.kind === 'month') {
    const index = period.from.year * 12 + (period.from.month - 1) + steps
    return periodContaining('month', {
      year: Math.floor(index / 12),
      month: (index % 12) + 1,
      day: 1,
    })
  }
  return periodContaining('year', { year: period.from.year + steps, month: 1, day: 1 })
}

/** Whether the day is in the period, its first and last day included. */
export function includesDay(period: Period, day: Day): boolean {
  return compareDays(period.from, day) <= 0 && compareDays(day, period.to) <= 0
}

/**
 * The days typed in «Fra» and «Til» as a period, or which field to put right. An empty field and a
 * last day before the first are not sent to the API.
 */
export type ChosenPeriod =
  | { ok: true; period: Period }
  | { ok: false; field: 'from' | 'to'; reason: 'empty' }
  | { ok: false; field: 'to'; reason: 'to-before-from'; from: Day }

export function chosenPeriod(from: Day | null, to: Day | null): ChosenPeriod {
  if (!from) return { ok: false, field: 'from', reason: 'empty' }
  if (!to) return { ok: false, field: 'to', reason: 'empty' }
  if (compareDays(to, from) < 0) return { ok: false, field: 'to', reason: 'to-before-from', from }
  return { ok: true, period: { kind: 'chosen', from, to } }
}
