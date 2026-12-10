import { describe, expect, it } from 'vitest'
import { periodLabel, weeksLabel } from './seasonText'

describe('season texts (US-MD-04)', () => {
  it('shows the weeks as entered, also across the new year', () => {
    expect(weeksLabel({ fromWeek: 49, toWeek: 12 })).toBe('Uge 49–12')
  })

  it('AC2: shows winter 2026 from November 2026 to March 2027', () => {
    expect(periodLabel({ startsOn: '2026-11-30', endsOn: '2027-03-28' })).toBe(
      '30. nov. 2026 – 28. mar. 2027',
    )
  })

  it('keeps the first day of the year in that year', () => {
    expect(periodLabel({ startsOn: '2027-01-04', endsOn: '2027-01-10' })).toBe(
      '4. jan. 2027 – 10. jan. 2027',
    )
  })
})
