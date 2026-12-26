import { describe, expect, it } from 'vitest'
import { parseIsoDay } from '../weeks/weeks'
import { chosenPeriodError, kgLabel, kgText, periodText } from './overviewText'
import { chosenPeriod, periodContaining } from './periods'

const today = parseIsoDay('2026-12-15')

describe('texts in Overblik (US-OV-01)', () => {
  it('writes the month that is still running up to and including today', () => {
    expect(periodText(periodContaining('month', today), today)).toEqual({
      title: 'December, til og med 15. dec.',
    })
  })

  it('writes a month that is over by its name, with the year when it is another year', () => {
    expect(periodText(periodContaining('month', parseIsoDay('2026-11-03')), today)).toEqual({
      title: 'November',
    })
    expect(periodText(periodContaining('month', parseIsoDay('2025-11-03')), today)).toEqual({
      title: 'November 2025',
    })
  })

  it('writes a week with its days, and the running week up to today', () => {
    expect(periodText(periodContaining('week', parseIsoDay('2026-12-08')), today)).toEqual({
      title: 'Uge 50',
      dates: '7–13. dec.',
    })
    expect(periodText(periodContaining('week', today), today)).toEqual({
      title: 'Uge 51, til og med 15. dec.',
    })
  })

  it('writes a year, and the running year up to today', () => {
    expect(periodText(periodContaining('year', today), today)).toEqual({
      title: '2026, til og med 15. dec.',
    })
    expect(periodText(periodContaining('year', parseIsoDay('2025-06-01')), today)).toEqual({
      title: '2025',
    })
  })

  it('AC3: writes a chosen period as a range', () => {
    const chosen = chosenPeriod(parseIsoDay('2026-03-23'), parseIsoDay('2026-05-31'))
    expect(chosen.ok && periodText(chosen.period, today)).toEqual({ title: '23. mar. – 31. maj' })
  })

  it('writes kg with one decimal and a Danish comma', () => {
    expect(kgLabel(12_400)).toBe('12,4 kg')
    expect(kgLabel(1_234_560)).toBe('1.234,6 kg')
    expect(kgLabel(0)).toBe('0,0 kg')
  })

  it('AC7: says how much of the weight is missing a price', () => {
    expect(kgText({ netGrams: 9_800, missingPriceGrams: 1_300 })).toBe(
      '9,8 kg, heraf 1,3 kg mangler pris',
    )
    expect(kgText({ netGrams: 12_400, missingPriceGrams: 0 })).toBe('12,4 kg')
  })

  it('AC4: marks a customer that is not invoiced', () => {
    expect(kgText({ netGrams: 3_100, missingPriceGrams: 0 }, false)).toBe('3,1 kg, faktureres ikke')
  })

  it('AC3: tells what to choose when «Til» is before «Fra» or a field is empty', () => {
    const before = chosenPeriod(parseIsoDay('2026-12-10'), parseIsoDay('2026-12-01'))
    expect(chosenPeriodError(before, today)).toBe('Vælg en dato fra 10. dec. eller senere.')
    expect(chosenPeriodError(chosenPeriod(null, today), today)).toBe('Vælg en dato.')
  })
})
