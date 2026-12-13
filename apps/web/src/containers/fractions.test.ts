import { describe, expect, it } from 'vitest'
import { fractionChoices, fractionLabel, sameFraction } from './fractions'

describe('fractionLabel (US-BE-01 AC14)', () => {
  it.each([
    [1, 2, '½'],
    [1, 4, '¼'],
    [3, 4, '¾'],
    [1, 3, '⅓'],
    [2, 3, '⅔'],
    [2, 1, '2'],
    [3, 2, '1½'],
    [2, 4, '½'],
    [7, 10, '0,7'],
    [0, 1, '0'],
    [-3, 2, '-1½'],
  ])('writes %d/%d as %s', (numerator, denominator, label) => {
    expect(fractionLabel({ numerator, denominator })).toBe(label)
  })

  it('writes three thirds as exactly 1', () => {
    expect(fractionLabel({ numerator: 3, denominator: 3 })).toBe('1')
  })

  it('labels every fraction the administrator can choose with its own glyph', () => {
    for (const choice of fractionChoices) {
      expect(fractionLabel(choice)).toBe(choice.label)
    }
  })
})

describe('sameFraction', () => {
  it('compares by value', () => {
    expect(sameFraction({ numerator: 2, denominator: 4 }, { numerator: 1, denominator: 2 })).toBe(
      true,
    )
    expect(sameFraction({ numerator: 1, denominator: 3 }, { numerator: 1, denominator: 2 })).toBe(
      false,
    )
  })
})
