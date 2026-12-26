import { describe, expect, it } from 'vitest'
import type { CustomerPrice } from './customerPricesApi'
import {
  customerPriceSavedText,
  lastWeekYear,
  ownPricesNote,
  validPricePerKg,
} from './customerPriceText'
import type { CropPrice } from './pricesApi'

const defaultFromWeek20: CropPrice = {
  id: 'default',
  cropId: 'spinach',
  validFrom: '2026-05-11',
  fromYear: 2026,
  fromWeek: 20,
  pricePerKg: 100,
}

const restaurantBWeeks20To25: CustomerPrice = {
  id: 'own',
  cropId: 'spinach',
  customerId: 'restaurant-b',
  validFrom: '2026-05-11',
  validTo: '2026-06-21',
  fromYear: 2026,
  fromWeek: 20,
  toYear: 2026,
  toWeek: 25,
  pricePerKg: 120,
}

describe('ownPricesNote', () => {
  it('is empty when no customer has its own price', () => {
    expect(ownPricesNote([])).toBe('')
  })

  it('names one customer and counts several', () => {
    expect(ownPricesNote(['Gårdbutik'])).toBe('egen pris for Gårdbutik')
    expect(ownPricesNote(['Restaurant B', 'Gårdbutik'])).toBe('egen pris for 2 kunder')
  })
})

describe('lastWeekYear', () => {
  it('is the same year when the last week is not before the first', () => {
    expect(lastWeekYear(2026, 20, 25)).toBe(2026)
    expect(lastWeekYear(2026, 20, 20)).toBe(2026)
  })

  it('is the year after when the last week is before the first', () => {
    expect(lastWeekYear(2026, 50, 2)).toBe(2027)
  })
})

describe('validPricePerKg', () => {
  const prices = [defaultFromWeek20]
  const own = [restaurantBWeeks20To25]

  it('uses the customer price for its own customer', () => {
    expect(validPricePerKg(prices, own, 'restaurant-b', '2026-06-01')).toBe(120)
  })

  it('uses the price for every customer for the other customers', () => {
    expect(validPricePerKg(prices, own, 'restaurant-a', '2026-06-01')).toBe(100)
  })

  it('uses the price for every customer after the last week of the customer price', () => {
    expect(validPricePerKg(prices, own, 'restaurant-b', '2026-06-22')).toBe(100)
  })

  it('has no price before any price starts', () => {
    expect(validPricePerKg(prices, own, 'restaurant-b', '2026-05-10')).toBeUndefined()
  })
})

describe('customerPriceSavedText', () => {
  const current = { year: 2026, month: 6, day: 1 }

  it('names crop, customer, price and first week', () => {
    expect(
      customerPriceSavedText(
        'spinat',
        'Restaurant B',
        { ...restaurantBWeeks20To25, toWeek: undefined, toYear: undefined, validTo: undefined },
        current,
      ),
    ).toBe('Prisen for spinat til Restaurant B er gemt: 120 kr. pr. kg fra uge 20')
  })

  it('adds the last week when the price has one', () => {
    expect(customerPriceSavedText('spinat', 'Restaurant B', restaurantBWeeks20To25, current)).toBe(
      'Prisen for spinat til Restaurant B er gemt: 120 kr. pr. kg fra uge 20 til og med uge 25',
    )
  })
})
