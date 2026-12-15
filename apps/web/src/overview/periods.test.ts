import { describe, expect, it } from 'vitest'
import { parseIsoDay } from '../weeks/weeks'
import { chosenPeriod, includesDay, periodContaining, shiftPeriod, type Period } from './periods'

const day = parseIsoDay

function days(period: Period) {
  return [period.from, period.to].map((d) =>
    [d.year, String(d.month).padStart(2, '0'), String(d.day).padStart(2, '0')].join('-'),
  )
}

describe('periods in Overblik (US-OV-01)', () => {
  it('AC1: a month runs from the 1st to its last day', () => {
    expect(days(periodContaining('month', day('2030-03-14')))).toEqual(['2030-03-01', '2030-03-31'])
    expect(days(periodContaining('month', day('2028-02-10')))).toEqual(['2028-02-01', '2028-02-29'])
  })

  it('AC2: a week across a month end runs Monday to Sunday, and the months split it', () => {
    // Week 9 of 2030 runs from Monday 25 February to Sunday 3 March.
    const week = periodContaining('week', day('2030-02-28'))
    expect(days(week)).toEqual(['2030-02-25', '2030-03-03'])
    expect(days(periodContaining('month', week.from))).toEqual(['2030-02-01', '2030-02-28'])
    expect(days(periodContaining('month', week.to))).toEqual(['2030-03-01', '2030-03-31'])
  })

  it('a year runs from 1 January to 31 December', () => {
    expect(days(periodContaining('year', day('2026-12-15')))).toEqual(['2026-01-01', '2026-12-31'])
  })

  it('moves a week, a month and a year back and forth, also across the new year', () => {
    const december = periodContaining('month', day('2026-12-15'))
    expect(days(shiftPeriod(december, 1))).toEqual(['2027-01-01', '2027-01-31'])
    expect(days(shiftPeriod(december, -12))).toEqual(['2025-12-01', '2025-12-31'])
    const week53 = periodContaining('week', day('2026-12-31'))
    expect(days(shiftPeriod(week53, 1))).toEqual(['2027-01-04', '2027-01-10'])
    expect(days(shiftPeriod(periodContaining('year', day('2026-05-01')), -1))).toEqual([
      '2025-01-01',
      '2025-12-31',
    ])
  })

  it('knows whether a day is in the period, both ends included', () => {
    const march = periodContaining('month', day('2030-03-14'))
    expect(includesDay(march, day('2030-03-01'))).toBe(true)
    expect(includesDay(march, day('2030-03-31'))).toBe(true)
    expect(includesDay(march, day('2030-04-01'))).toBe(false)
  })

  it('AC3: any first and last day is a period, also a single day', () => {
    const chosen = chosenPeriod(day('2030-05-10'), day('2030-05-20'))
    expect(chosen.ok && days(chosen.period)).toEqual(['2030-05-10', '2030-05-20'])
    expect(chosenPeriod(day('2030-05-10'), day('2030-05-10')).ok).toBe(true)
  })

  it('AC3: rejects a last day before the first and an empty field', () => {
    expect(chosenPeriod(day('2030-05-21'), day('2030-05-20'))).toEqual({
      ok: false,
      field: 'to',
      reason: 'to-before-from',
      from: day('2030-05-21'),
    })
    expect(chosenPeriod(null, day('2030-05-20'))).toEqual({
      ok: false,
      field: 'from',
      reason: 'empty',
    })
    expect(chosenPeriod(day('2030-05-20'), null)).toEqual({
      ok: false,
      field: 'to',
      reason: 'empty',
    })
  })
})
