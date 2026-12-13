import { describe, expect, it } from 'vitest'
import { fractionChoices, fractionLabel } from './fractions'

describe('fractionLabel (US-BE-01 AC14)', () => {
  it.each([
    [0.5, '½'],
    [0.25, '¼'],
    [0.75, '¾'],
    [0.333, '⅓'],
    [0.667, '⅔'],
    [2, '2'],
    [1.5, '1½'],
    [0.999, '1'],
    [0.7, '0,7'],
  ])('writes %d as %s', (amount, label) => {
    expect(fractionLabel(amount)).toBe(label)
  })

  it('labels every fraction the administrator can choose with its own glyph', () => {
    for (const choice of fractionChoices) {
      expect(fractionLabel(choice.value)).toBe(choice.label)
    }
  })
})
