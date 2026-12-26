import { describe, expect, it } from 'vitest'
import {
  amountCell,
  isBefore,
  isoMonth,
  monthDays,
  priceCell,
  shiftMonth,
  statementTitle,
} from './statementText'

describe('statement texts (US-MO-01)', () => {
  it('names the statement with the customer and the month with its year', () => {
    expect(statementTitle('Restaurant B', { year: 2026, month: 11 })).toBe(
      'Restaurant B, november 2026',
    )
  })

  it('shows the price, «Gratis» for free weighings and «–» when the price is missing', () => {
    expect(priceCell({ priceStatus: 'PRICED', pricePerKg: 120 })).toBe('120,00 kr.')
    expect(priceCell({ priceStatus: 'FREE' })).toBe('Gratis')
    expect(priceCell({ priceStatus: 'MISSING' })).toBe('–')
  })

  it('AC4: shows the amount to øre, 0,00 kr. for free weighings and «–» when the price is missing', () => {
    expect(amountCell({ priceStatus: 'PRICED', amount: 3480 })).toBe('3.480,00 kr.')
    expect(amountCell({ priceStatus: 'PRICED', amount: 12.48 })).toBe('12,48 kr.')
    expect(amountCell({ priceStatus: 'FREE', amount: 0 })).toBe('0,00 kr.')
    expect(amountCell({ priceStatus: 'MISSING', amount: 0 })).toBe('–')
  })

  it('moves between months across the new year', () => {
    expect(shiftMonth({ year: 2026, month: 1 }, -1)).toEqual({ year: 2025, month: 12 })
    expect(shiftMonth({ year: 2026, month: 12 }, 1)).toEqual({ year: 2027, month: 1 })
    expect(isBefore({ year: 2026, month: 11 }, { year: 2026, month: 12 })).toBe(true)
    expect(isBefore({ year: 2026, month: 12 }, { year: 2026, month: 12 })).toBe(false)
  })

  it('gives the month as the API takes it and its first and last day', () => {
    expect(isoMonth({ year: 2026, month: 3 })).toBe('2026-03')
    expect(monthDays({ year: 2028, month: 2 })).toEqual({ from: '2028-02-01', to: '2028-02-29' })
    expect(monthDays({ year: 2026, month: 11 })).toEqual({ from: '2026-11-01', to: '2026-11-30' })
  })
})
