import { describe, expect, it } from 'vitest'
import { parseIsoDay } from '../weeks/weeks'
import {
  deliveredByGardener,
  deliveryToast,
  parseFeeAmount,
  perDelivery,
  rateLabel,
  rateOn,
} from './feeText'

const current = parseIsoDay('2026-12-08')
const rates = [
  { validFrom: '2026-01-01', amount: 80 },
  { validFrom: '2026-06-01', amount: 90 },
]

describe('parseFeeAmount', () => {
  it('reads kroner with a comma or point and allows 0', () => {
    expect(parseFeeAmount('150')).toBe(150)
    expect(parseFeeAmount('75,50')).toBe(75.5)
    expect(parseFeeAmount(' 75.5 ')).toBe(75.5)
    expect(parseFeeAmount('0')).toBe(0)
  })

  it('rejects anything else', () => {
    for (const text of ['', '-1', '1,005', '1.250,00', 'abc', '1234567']) {
      expect(parseFeeAmount(text)).toBeNull()
    }
  })
})

describe('rateOn', () => {
  it('gives the amount valid on the day, and none before the first (AC1)', () => {
    expect(rateOn(rates, '2025-12-31')).toBeUndefined()
    expect(rateOn(rates, '2026-05-31')?.amount).toBe(80)
    expect(rateOn(rates, '2026-06-01')?.amount).toBe(90)
  })
})

describe('texts', () => {
  it('writes amounts and dates as in docs/design/ui-text.md', () => {
    expect(perDelivery(80)).toBe('80,00 kr. pr. levering')
    expect(rateLabel(rates[1], current)).toBe('Fra 1. jun.: 90,00 kr. pr. levering')
    expect(rateLabel({ validFrom: '2025-03-01', amount: 75.5 }, current)).toBe(
      'Fra 1. mar. 2025: 75,50 kr. pr. levering',
    )
  })

  it('names the customer on the switch and in the toast', () => {
    expect(deliveredByGardener('Restaurant B')).toBe('Restaurant B leveret af gartner')
    expect(deliveryToast('Restaurant B', true)).toBe('Levering til Restaurant B i dag er noteret')
    expect(deliveryToast('Restaurant B', false)).toBe('Levering til Restaurant B i dag er fjernet')
  })
})
