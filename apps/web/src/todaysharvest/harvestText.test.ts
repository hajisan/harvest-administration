import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import type { Customer } from '../customers/customersApi'
import { parseIsoDay } from '../weeks/weeks'
import { byCustomer, noOrdersText } from './harvestText'
import type { HarvestLine } from './todaysHarvestApi'

const restaurantA: Customer = {
  id: 'a',
  name: 'Restaurant A',
  invoiced: true,
  archived: false,
  deliveryFeeApplies: false,
  tagColour: 'BLAABAER',
}
const restaurantB: Customer = {
  id: 'b',
  name: 'Restaurant B',
  invoiced: true,
  archived: false,
  deliveryFeeApplies: false,
  tagColour: 'KOBBER',
}
const shop: Customer = {
  id: 'shop',
  name: 'Gårdbutik',
  invoiced: false,
  archived: false,
  deliveryFeeApplies: false,
  tagColour: 'HINDBAER',
}

function crop(id: string, name: string): Crop {
  return { id, name, categoryId: 'leaves', containerIds: [], archived: false }
}

const crops = new Map([
  ['salvie', crop('salvie', 'Salvie')],
  ['groenkaal', crop('groenkaal', 'Grønkål')],
  ['aerter', crop('aerter', 'Ærter')],
])

function line(id: string, customerId: string, cropId: string, harvested = false): HarvestLine {
  return {
    id,
    customerId,
    cropId,
    deliveryDate: '2026-12-12',
    containerCount: 1,
    containerId: 'crate',
    planStatus: 'IN_SEASON',
    harvested,
  }
}

describe('today’s harvest grouped by customer (US-DH-01 AC1)', () => {
  it('groups by customer in the customers’ order, sorts by crop in Danish and counts the harvested', () => {
    const groups = byCustomer(
      [
        line('1', 'b', 'salvie'),
        line('2', 'a', 'aerter', true),
        line('3', 'a', 'salvie'),
        line('4', 'a', 'groenkaal', true),
      ],
      [restaurantA, restaurantB, shop],
      crops,
    )

    expect(groups.map((group) => group.customer.name)).toEqual(['Restaurant A', 'Restaurant B'])
    expect(groups[0].lines.map((each) => each.id)).toEqual(['4', '3', '2'])
    expect(groups[0].harvested).toBe(2)
    expect(groups[1].harvested).toBe(0)
  })
})

describe('the page without orders', () => {
  const saturday = parseIsoDay('2026-12-12')

  it('names the weekday and the next day with orders with the date helper', () => {
    expect(noOrdersText(saturday, '2026-12-14')).toBe(
      'Køkkenerne har ikke bestilt noget til lørdag. Næste bestilling er til man. 14. dec.',
    )
  })

  it('writes the year when the next order is in another year', () => {
    expect(noOrdersText(parseIsoDay('2026-12-31'), '2027-01-04')).toBe(
      'Køkkenerne har ikke bestilt noget til torsdag. Næste bestilling er til man. 4. jan. 2027.',
    )
  })

  it('says only what is missing when nothing is ordered later', () => {
    expect(noOrdersText(saturday, undefined)).toBe('Køkkenerne har ikke bestilt noget til lørdag.')
  })
})
