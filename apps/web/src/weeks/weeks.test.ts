import { describe, expect, it } from 'vitest'
import { parseWeek, parseWeeks } from './weeks'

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
