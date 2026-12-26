import { describe, expect, it } from 'vitest'
import type { CropPrice } from './pricesApi'
import { parseIsoDay } from '../weeks/weeks'
import {
  datesLabel,
  fromWeekInSentence,
  parsePrice,
  priceLabel,
  priceOn,
  todayIso,
  weeksLabel,
} from './priceText'

const in2026 = parseIsoDay('2026-12-11')
const in2027 = parseIsoDay('2027-01-04')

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

  it('writes a whole price without øre and other prices with two decimals', () => {
    expect(priceLabel(125)).toBe('125 kr. pr. kg')
    expect(priceLabel(38)).toBe('38 kr. pr. kg')
    expect(priceLabel(12.5)).toBe('12,50 kr. pr. kg')
    expect(priceLabel(7.05)).toBe('7,05 kr. pr. kg')
    expect(priceLabel(1250)).toBe('1.250 kr. pr. kg')
  })
})

describe('price periods (US-PR-01)', () => {
  it('AC1: a price without an end runs from its week until further notice', () => {
    expect(weeksLabel(week30)).toBe('Fra uge 30')
    expect(datesLabel(week30, in2026)).toBe('Fra 20. jul.')
  })

  it('AC2: a price ended by the next shows both weeks', () => {
    expect(weeksLabel(week20)).toBe('Uge 20–29')
    expect(datesLabel(week20, in2026)).toBe('11. maj – 19. jul.')
  })

  it('writes the year in the dates only when it is not the current year', () => {
    expect(datesLabel(week20, in2027)).toBe('11. maj – 19. jul. 2026')
    expect(datesLabel(week30, in2027)).toBe('Fra 20. jul. 2026')
  })

  it('says from which week a new price applies, with the year when it is another', () => {
    expect(fromWeekInSentence(week30, in2026)).toBe('fra uge 30')
    expect(fromWeekInSentence(week30, in2027)).toBe('fra uge 30 i 2026')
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
