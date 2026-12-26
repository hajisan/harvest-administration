import { describe, expect, it } from 'vitest'
import {
  aboutWeighing,
  markedFreeText,
  missingTitle,
  priceNotSavedText,
  priceSavedText,
  validPriceUsedText,
  weighingsCount,
} from './missingPriceText'

const current = { year: 2026, month: 12, day: 15 }

describe('texts about weighings missing a price (US-VE-03)', () => {
  it('counts weighings in Danish', () => {
    expect(weighingsCount(1)).toBe('1 vejning')
    expect(weighingsCount(2)).toBe('2 vejninger')
    expect(missingTitle(3)).toBe('3 vejninger mangler pris')
  })

  it('AC1: names the customer, the day and the net weight', () => {
    expect(aboutWeighing('Restaurant B', '2026-12-08', 2350, current)).toBe(
      'Restaurant B, tir. 8. dec., 2.350 g',
    )
  })

  it('writes the year of a weighing from another year', () => {
    expect(aboutWeighing('Restaurant A', '2025-12-09', 500, current)).toBe(
      'Restaurant A, tir. 9. dec. 2025, 500 g',
    )
  })

  it('confirms as the design system says', () => {
    expect(priceSavedText('pastinak', 32, { weekYear: 2026, week: 50 }, current)).toBe(
      'Prisen for pastinak er gemt: 32 kr. pr. kg fra uge 50',
    )
    expect(priceSavedText('pastinak', 32.5, { weekYear: 2025, week: 52 }, current)).toBe(
      'Prisen for pastinak er gemt: 32,50 kr. pr. kg fra uge 52 i 2025',
    )
    expect(markedFreeText('Pastinak')).toBe('Pastinak er markeret gratis')
    expect(validPriceUsedText('pastinak', 35)).toBe(
      'Den gældende pris er brugt for pastinak: 35 kr. pr. kg',
    )
  })

  it('says which week already has a price', () => {
    expect(priceNotSavedText('overlap', 'Pastinak', 50)).toBe(
      'Pastinak har allerede en pris fra uge 50. Brug den, eller vælg en anden uge.',
    )
  })
})
