import { describe, expect, it } from 'vitest'
import type { CropPrice } from './pricesApi'
import { datesLabel, parsePrice, priceLabel, priceOn, todayIso, weeksLabel } from './priceText'

const week20: CropPrice = {
  id: 'price-20',
  cropId: 'spinach',
  validFrom: '2026-05-11',
  validTo: '2026-07-19',
  fromYear: 2026,
  fromWeek: 20,
  toYear: 2026,
  toWeek: 29,
  pricePerKg: 100,
}

const week30: CropPrice = {
  id: 'price-30',
  cropId: 'spinach',
  validFrom: '2026-07-20',
  fromYear: 2026,
  fromWeek: 30,
  pricePerKg: 80,
}

describe('price per kg as typed (US-PR-01)', () => {
  it.each([
    ['100', 100],
    ['12,50', 12.5],
    ['12.5', 12.5],
    [' 7,05 ', 7.05],
  ])('reads %s as %s', (text, price) => {
    expect(parsePrice(text)).toBe(price)
  })

  it.each(['', '0', '0,00', '-5', '12,345', '1.250,50', 'kr', '123456789'])(
    'rejects %s',
    (text) => {
      expect(parsePrice(text)).toBeNull()
    },
  )

  it('shows the price with two decimals and a Danish comma', () => {
    expect(priceLabel(100)).toBe('100,00 kr./kg')
    expect(priceLabel(12.5)).toBe('12,50 kr./kg')
  })
})

describe('price periods (US-PR-01)', () => {
  it('AC1: a price without an end runs from its week until further notice', () => {
    expect(weeksLabel(week30)).toBe('Fra uge 30, 2026')
    expect(datesLabel(week30)).toBe('20. jul. 2026 – indtil videre')
  })

  it('AC2: a price ended by the next shows both weeks', () => {
    expect(weeksLabel(week20)).toBe('Uge 20, 2026 – uge 29, 2026')
    expect(datesLabel(week20)).toBe('11. maj 2026 – 19. jul. 2026')
  })

  it('AC4: finds the price valid on a day, also on the first and last day', () => {
    const prices = [week20, week30]

    expect(priceOn(prices, '2026-05-10')).toBeUndefined()
    expect(priceOn(prices, '2026-05-11')).toBe(week20)
    expect(priceOn(prices, '2026-07-19')).toBe(week20)
    expect(priceOn(prices, '2026-07-20')).toBe(week30)
    expect(priceOn(prices, '2030-01-01')).toBe(week30)
  })

  it('gives today as a local ISO date', () => {
    expect(todayIso(new Date(2026, 4, 9, 23, 30))).toBe('2026-05-09')
  })
})
