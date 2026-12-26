import { describe, expect, it } from 'vitest'
import { parseWeek, parseWeeks, shiftWeek } from './weeks'

describe('expected weeks (US-MD-01)', () => {
  it('reads weeks 30–48', () => {
    expect(parseWeeks('30', '48')).toEqual({ ok: true, fromWeek: 30, toWeek: 48 })
  })

  it('allows a season across the year boundary', () => {
    expect(parseWeeks('49', '12')).toEqual({ ok: true, fromWeek: 49, toWeek: 12 })
  })

  it('treats two empty fields as no expected weeks', () => {
    expect(parseWeeks(' ', '')).toEqual({ ok: true })
  })

  it.each([
    ['30', ''],
    ['', '48'],
  ])('rejects only one week (%s, %s)', (from, to) => {
    expect(parseWeeks(from, to)).toEqual({ ok: false, reason: 'weeks-pair' })
  })

  it.each([
    ['0', '48'],
    ['30', '54'],
    ['3.5', '10'],
    ['-1', '10'],
    ['uge', '10'],
  ])('rejects a week outside 1–53 (%s, %s)', (from, to) => {
    expect(parseWeeks(from, to)).toEqual({ ok: false, reason: 'weeks-range' })
  })
})

describe('one ISO week (US-PR-01)', () => {
  it.each([
    ['20', 20],
    [' 53 ', 53],
    ['1', 1],
  ])('reads %s as week %s', (text, week) => {
    expect(parseWeek(text)).toBe(week)
  })

  it.each(['', '0', '54', '2.5', 'uge 20'])('rejects %s', (text) => {
    expect(parseWeek(text)).toBeNull()
  })
})

describe('neighbouring weeks (US-HL-01)', () => {
  it('moves one week within a year', () => {
    expect(shiftWeek(2026, 50, -1)).toEqual({ weekYear: 2026, week: 49 })
    expect(shiftWeek(2026, 50, 1)).toEqual({ weekYear: 2026, week: 51 })
  })

  it('moves across the new year, also from a year with 53 weeks', () => {
    expect(shiftWeek(2026, 53, 1)).toEqual({ weekYear: 2027, week: 1 })
    expect(shiftWeek(2027, 1, -1)).toEqual({ weekYear: 2026, week: 53 })
    expect(shiftWeek(2027, 52, 1)).toEqual({ weekYear: 2028, week: 1 })
  })
})
