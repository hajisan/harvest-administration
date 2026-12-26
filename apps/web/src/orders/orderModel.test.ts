import { describe, expect, it } from 'vitest'
import { busyPercent, isBusy, toHarvestByDay } from './orderModel'
import type { OrderCrop, OrderLine } from './ordersApi'

const MONDAY = '2030-07-29'
const TUESDAY = '2030-07-30'
const RESTAURANT_A = 'restaurant-a'
const RESTAURANT_B = 'restaurant-b'

let nextId = 0

function line(customerId: string, deliveryDate: string, containerId = 'crate'): OrderLine {
  nextId += 1
  return {
    id: `line-${nextId}`,
    customerId,
    deliveryDate,
    containerCount: 1,
    containerId,
  }
}

function crop(cropId: string, lines: OrderLine[]): OrderCrop {
  return {
    itemId: `item-${cropId}`,
    cropId,
    status: 'IN_SEASON',
    orderable: true,
    prices: [],
    lines,
  }
}

describe('to harvest per day (US-BE-02 AC3)', () => {
  it('counts Spinach as 2 on Tuesday when A orders 2 × Crate and 1 × Half crate and B 1 × Crate', () => {
    const spinach = crop('spinach', [
      { ...line(RESTAURANT_A, TUESDAY, 'crate'), containerCount: 2 },
      line(RESTAURANT_A, TUESDAY, 'half-crate'),
      line(RESTAURANT_B, TUESDAY, 'crate'),
    ])

    const toHarvest = toHarvestByDay([spinach], [MONDAY, TUESDAY])

    expect(toHarvest.get(TUESDAY)).toBe(2)
    expect(toHarvest.get(MONDAY)).toBe(0)
  })

  it('counts each crop per kitchen, for both kitchens together', () => {
    const crops = [
      crop('spinach', [line(RESTAURANT_A, TUESDAY), line(RESTAURANT_B, TUESDAY)]),
      crop('kale', [line(RESTAURANT_A, TUESDAY)]),
      crop('carrot', [line(RESTAURANT_B, MONDAY)]),
    ]

    const toHarvest = toHarvestByDay(crops, [MONDAY, TUESDAY])

    expect(toHarvest.get(MONDAY)).toBe(1)
    expect(toHarvest.get(TUESDAY)).toBe(3)
  })

  it('counts a crop that can no longer be ordered, because its lines are still to be harvested', () => {
    const paused = { ...crop('kale', [line(RESTAURANT_A, MONDAY)]), orderable: false }

    expect(toHarvestByDay([paused], [MONDAY]).get(MONDAY)).toBe(1)
  })

  it('is 0 on every day of a week without lines', () => {
    const toHarvest = toHarvestByDay([crop('spinach', [])], [MONDAY, TUESDAY])

    expect([...toHarvest.values()]).toEqual([0, 0])
  })
})

describe('a busy day (US-BE-02 AC3)', () => {
  it('is busy from 10', () => {
    expect(isBusy(9)).toBe(false)
    expect(isBusy(10)).toBe(true)
  })

  it('fills the bar at 30 and never beyond', () => {
    expect(busyPercent(0)).toBe(0)
    expect(busyPercent(15)).toBe(50)
    expect(busyPercent(30)).toBe(100)
    expect(busyPercent(45)).toBe(100)
  })
})
