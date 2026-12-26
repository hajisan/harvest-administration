import { describe, expect, it } from 'vitest'
import {
  monthLabel,
  statementMonthLabel,
  throughLabel,
  timeLabel,
  dateLabel,
  dateRangeLabel,
  documentDateLabel,
  documentRangeLabel,
  dayInSentence,
  dayLabel,
  weekdayAndDateLabel,
  weekdayLabel,
  weekdayName,
  weekDatesLabel,
  weekLabel,
  yearsLabel,
} from './dateText'
import { daysOfWeek, isoWeekOf, parseIsoDay } from './weeks'

const in2026 = { year: 2026, month: 12, day: 11 }

describe('day and date labels', () => {
  it('writes a day in a heading with a capital weekday', () => {
    expect(dayLabel('2026-12-08', in2026)).toBe('Tir. 8. dec.')
  })

  it('writes a day in a sentence in lower case', () => {
    expect(dayInSentence('2026-12-04', in2026)).toBe('fre. 4. dec.')
  })

  it.each([
    ['2026-01-05', 'Man. 5. jan.'],
    ['2026-05-14', 'Tor. 14. maj'],
    ['2026-09-06', 'Søn. 6. sep.'],
    ['2026-10-10', 'Lør. 10. okt.'],
  ])('uses the short Danish weekday and month for %s', (iso, label) => {
    expect(dayLabel(iso, in2026)).toBe(label)
  })

  it('writes the year only when it is not the current year', () => {
    expect(dateLabel('2026-11-30', in2026)).toBe('30. nov.')
    expect(dateLabel('2025-11-30', in2026)).toBe('30. nov. 2025')
    expect(dayLabel('2027-01-04', in2026)).toBe('Man. 4. jan. 2027')
  })
})

describe('days in a week (Bestilling)', () => {
  it('writes the weekday alone with a capital, for a day card', () => {
    expect(weekdayLabel('2026-12-10')).toBe('Tor.')
  })

  it('writes a column heading with the weekday and the day of the month', () => {
    expect(weekdayAndDateLabel('2026-12-07')).toBe('Man. 7.')
  })

  it('writes the whole weekday when it stands alone in a sentence', () => {
    expect(weekdayName('2026-12-10')).toBe('torsdag')
    expect(weekdayName('2026-12-12')).toBe('lørdag')
  })
})

describe('weeks', () => {
  it('writes a week as "Uge 50"', () => {
    expect(weekLabel(50)).toBe('Uge 50')
  })

  it('writes the days of a week within a month', () => {
    expect(weekDatesLabel(2026, 50, in2026)).toBe('7–13. dec.')
  })

  it('writes the days of a week across a month with spaces around the dash', () => {
    expect(weekDatesLabel(2026, 49, in2026)).toBe('30. nov. – 6. dec.')
  })

  it('writes the year of a week in another year once at the end', () => {
    expect(weekDatesLabel(2025, 50, in2026)).toBe('8–14. dec. 2025')
  })

  it('writes the year after the day it belongs to when a week spans the new year', () => {
    expect(weekDatesLabel(2026, 1, in2026)).toBe('29. dec. 2025 – 4. jan.')
  })

  it.each([
    ['2026-12-08', 2026, 50],
    ['2025-12-29', 2026, 1],
    ['2027-01-03', 2026, 53],
    ['2027-01-04', 2027, 1],
    ['2021-01-03', 2020, 53],
  ])('finds the ISO week of %s', (iso, weekYear, week) => {
    expect(isoWeekOf(parseIsoDay(iso))).toEqual({ weekYear, week })
  })

  it('finds Monday and Sunday of a week', () => {
    expect(daysOfWeek(2026, 53)).toEqual({
      monday: { year: 2026, month: 12, day: 28 },
      sunday: { year: 2027, month: 1, day: 3 },
    })
  })
})

describe('ranges and years', () => {
  it('writes a range across months', () => {
    expect(dateRangeLabel('2026-03-23', '2026-05-31', in2026)).toBe('23. mar. – 31. maj')
  })

  it('writes one year for a period in one year', () => {
    expect(yearsLabel('2026-03-23', '2026-05-31')).toBe('2026')
  })

  it('writes both years for a period over the new year', () => {
    expect(yearsLabel('2026-11-30', '2027-03-28')).toBe('2026/27')
  })
})

describe('dates on a document (harvest record)', () => {
  it('always writes the year of a day', () => {
    expect(documentDateLabel('2026-12-18')).toBe('18. dec. 2026')
  })

  it('always writes the year of a period, once when both days are in it', () => {
    expect(documentRangeLabel('2026-01-01', '2026-12-31')).toBe('1. jan. – 31. dec. 2026')
    expect(documentRangeLabel('2030-03-04', '2030-03-10')).toBe('4–10. mar. 2030')
    expect(documentRangeLabel('2026-12-28', '2027-01-03')).toBe('28. dec. 2026 – 3. jan. 2027')
  })
})

describe('months and running periods', () => {
  it('writes a month as a heading, with the year when it is another year', () => {
    expect(monthLabel(2026, 12, in2026)).toBe('December')
    expect(monthLabel(2025, 11, in2026)).toBe('November 2025')
  })

  it('writes the month of a statement always with the year, capitalised by the arrows', () => {
    expect(statementMonthLabel(2026, 11)).toBe('November 2026')
    expect(statementMonthLabel(2026, 3, false)).toBe('marts 2026')
  })

  it('writes a period that runs up to and including a day', () => {
    expect(throughLabel('December', '2026-12-15', in2026)).toBe('December, til og med 15. dec.')
  })
})

describe('time of day', () => {
  it('writes the time in Danish time with a full stop, summer and winter', () => {
    expect(timeLabel('2026-12-08T09:41:00Z')).toBe('10.41')
    expect(timeLabel('2026-07-08T05:05:00Z')).toBe('07.05')
  })
})
