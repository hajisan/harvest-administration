import { describe, expect, it } from 'vitest'
import { parseTare } from './tare'

describe('parseTare (US-MD-03 AC2)', () => {
  it('accepts whole grams, also with a thousands separator', () => {
    expect(parseTare('1800')).toBe(1800)
    expect(parseTare('1.800')).toBe(1800)
    expect(parseTare(' 650 ')).toBe(650)
  })

  it.each(['0', '-650', '', 'abc', '12,5', '50001'])('rejects %j', (text) => {
    expect(parseTare(text)).toBeNull()
  })
})
