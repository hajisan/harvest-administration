import { describe, expect, it } from 'vitest'
import { parseIsoDay } from '../weeks/weeks'
import { periodLabel, seasonTitle, weeksLabel } from './seasonText'

const in2026 = parseIsoDay('2026-12-11')

describe('season texts (US-MD-04)', () => {
  it('shows the weeks as entered, also across the new year', () => {
    expect(weeksLabel({ fromWeek: 49, toWeek: 12 })).toBe('Uge 49–12')
  })

  it('AC2: shows winter 2026 from November 2026 to March 2027', () => {
    expect(periodLabel({ startsOn: '2026-11-30', endsOn: '2027-03-28' }, in2026)).toBe(
      '30. nov. – 28. mar. 2027',
    )
  })

  it('keeps the first day of the year in that year', () => {
    expect(periodLabel({ startsOn: '2027-01-04', endsOn: '2027-01-10' }, in2026)).toBe(
      '4–10. jan. 2027',
    )
  })

  it('names a season across the new year with both years', () => {
    const winter = { name: 'Vinter', startsOn: '2026-11-30', endsOn: '2027-03-28' }
    expect(seasonTitle({ ...winter, spansNewYear: true })).toBe('Vinter 2026/27')
    expect(
      seasonTitle({
        name: 'Sommer',
        startsOn: '2026-06-01',
        endsOn: '2026-08-30',
        spansNewYear: false,
      }),
    ).toBe('Sommer')
  })
})
