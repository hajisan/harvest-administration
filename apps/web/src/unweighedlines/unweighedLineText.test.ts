import { describe, expect, it } from 'vitest'
import {
  lineAmountLabel,
  parseUnitPriceOre,
  quantityAndPrice,
  sourceText,
  unitPriceInput,
} from './unweighedLineText'

describe('parseUnitPriceOre', () => {
  it('reads kroner with a comma or a point as whole øre', () => {
    expect(parseUnitPriceOre('200')).toBe(20_000)
    expect(parseUnitPriceOre('12,5')).toBe(1_250)
    expect(parseUnitPriceOre(' 0.07 ')).toBe(7)
  })

  it('allows 0 kr.', () => {
    expect(parseUnitPriceOre('0')).toBe(0)
  })

  it('rejects a negative price, fractions of øre, thousand separators and text (AC7)', () => {
    for (const text of ['-1', '1,005', '1.250,00', '', 'tohundrede', '123456789']) {
      expect(parseUnitPriceOre(text)).toBeNull()
    }
  })
})

describe('lineAmountLabel', () => {
  it('is quantity times price per piece, exact in øre (AC1)', () => {
    expect(lineAmountLabel(3, 20_000)).toBe('600,00 kr.')
    expect(lineAmountLabel(3, 33)).toBe('0,99 kr.')
    expect(lineAmountLabel(7, 1_235)).toBe('86,45 kr.')
  })
})

describe('line texts', () => {
  it('writes the quantity and the price per piece', () => {
    expect(quantityAndPrice(3, 200)).toBe('3 × 200,00 kr.')
  })

  it('says where the line was registered (AC3)', () => {
    expect(sourceText.VEJNING).toBe('Fra Vejning')
    expect(sourceText.STATEMENT).toBe('Tilføjet på opgørelsen')
  })

  it('writes a price back into the field without thousand separators', () => {
    expect(unitPriceInput(1250.5)).toBe('1250,5')
  })
})
