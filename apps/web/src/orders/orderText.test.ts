import { describe, expect, it } from 'vitest'
import type { Container } from '../containers/containersApi'
import {
  amountLabel,
  containersText,
  leftInPanel,
  leftOnRow,
  priceOnDay,
  quantityText,
  toHarvestSentence,
  weekPrice,
} from './orderText'

const containers = new Map<string, Container>([
  ['crate', { id: 'crate', name: 'Kasse', icon: 'CRATE', tareGrams: 900 }],
  ['half-crate', { id: 'half-crate', name: 'Halv kasse', icon: 'LOW_CRATE', tareGrams: 600 }],
  ['tub', { id: 'tub', name: '5 L kondibøtte', icon: 'TUB', tareGrams: 200 }],
])

const plan = { planContainerCount: 8, planContainerId: 'crate' }

describe('texts on the order page (US-BE-01)', () => {
  it('AC10: writes what is left of the plan for both kitchens: "½ af 8 tilbage"', () => {
    expect(leftOnRow(plan, { numerator: 1, denominator: 2 }, containers)).toEqual({
      text: '½ af 8 tilbage',
      over: false,
    })
    expect(leftOnRow(plan, { numerator: 0, denominator: 1 }, containers)?.text).toBe(
      '0 af 8 tilbage',
    )
  })

  it('AC3: writes more than the plan as "1 kasse over", never as a negative number', () => {
    expect(leftOnRow(plan, { numerator: -1, denominator: 1 }, containers)).toEqual({
      text: '1 kasse over',
      over: true,
    })
    expect(leftOnRow(plan, { numerator: -3, denominator: 2 }, containers)?.text).toBe(
      '1½ kasse over',
    )
  })

  it('AC3: the panel says "1½ over planen"', () => {
    expect(leftInPanel(plan, { numerator: -3, denominator: 2 })).toEqual({
      text: '1½ over planen',
      over: true,
    })
  })

  it('writes nothing about what is left when the plan has no quantity', () => {
    expect(leftOnRow({}, undefined, containers)).toBeNull()
    expect(leftInPanel({}, undefined)).toBeNull()
  })

  it('writes the crop’s containers with the plan’s first: "Kasse, halv kasse, 5 L kondibøtte"', () => {
    expect(
      containersText({ containerIds: ['half-crate', 'tub', 'crate'] }, 'crate', containers),
    ).toBe('Kasse, halv kasse, 5 L kondibøtte')
    expect(containersText({ containerIds: [] }, undefined, containers)).toBe('–')
  })

  it('writes a line as number × container in lower case', () => {
    expect(quantityText({ containerCount: 2, containerId: 'tub' }, containers)).toBe(
      '2 × 5 L kondibøtte',
    )
  })

  it('AC9: writes an amount in kr. with øre', () => {
    expect(amountLabel(374.6)).toBe('374,60 kr.')
    expect(amountLabel(1496)).toBe('1.496,00 kr.')
  })
})

describe('the kitchen’s price per kg (US-PR-02)', () => {
  const days = ['2026-12-07', '2026-12-08', '2026-12-09', '2026-12-10', '2026-12-11', '2026-12-12']

  it('AC1: the row has the price when it is the same on every order day', () => {
    expect(weekPrice({ prices: days.map((date) => ({ date, pricePerKg: 125 })) })).toBe(125)
  })

  it('AC1: the row has no price when it changes during the week or some days have none', () => {
    const changing = days.map((date) => ({ date, pricePerKg: date < '2026-12-10' ? 120 : 130 }))
    const partly = days.map((date) => (date < '2026-12-10' ? { date } : { date, pricePerKg: 90 }))

    expect(weekPrice({ prices: changing })).toBeUndefined()
    expect(weekPrice({ prices: partly })).toBeUndefined()
    expect(weekPrice({ prices: days.map((date) => ({ date })) })).toBeUndefined()
  })

  it('AC1: the panel has the delivery day’s price, or none', () => {
    const prices = days.map((date) => (date < '2026-12-10' ? { date } : { date, pricePerKg: 130 }))

    expect(priceOnDay({ prices }, '2026-12-10')).toBe(130)
    expect(priceOnDay({ prices }, '2026-12-09')).toBeUndefined()
  })
})

describe('the busy bar (US-BE-02 AC3)', () => {
  it('says the number of crops to harvest for both kitchens, and a busy day in words', () => {
    expect(toHarvestSentence(1, false)).toBe('1 afgrøde at høste for begge køkkener')
    expect(toHarvestSentence(8, false)).toBe('8 afgrøder at høste for begge køkkener')
    expect(toHarvestSentence(12, true)).toBe(
      '12 afgrøder at høste for begge køkkener, en travl dag',
    )
  })
})
