import { describe, expect, it } from 'vitest'
import { recordFileTitle } from './harvestRecordText'
import { periodContaining } from './periods'

describe('the name the harvest record is saved under as PDF', () => {
  const day = { year: 2026, month: 12, day: 9 }

  it('has the year, the month or the week', () => {
    expect(recordFileTitle(periodContaining('year', day))).toBe('Høstopgørelse 2026')
    expect(recordFileTitle(periodContaining('month', day))).toBe('Høstopgørelse 2026-12')
    expect(recordFileTitle(periodContaining('week', day))).toBe('Høstopgørelse 2026 uge 50')
  })

  it('has the week’s own year when the week starts in the year before', () => {
    const newYear = { year: 2026, month: 1, day: 1 }
    expect(recordFileTitle(periodContaining('week', newYear))).toBe('Høstopgørelse 2026 uge 1')
  })

  it('has the first and last day of a chosen period', () => {
    const from = { year: 2026, month: 3, day: 1 }
    const to = { year: 2026, month: 6, day: 15 }
    expect(recordFileTitle({ kind: 'chosen', from, to })).toBe(
      'Høstopgørelse 2026-03-01 til 2026-06-15',
    )
  })
})
