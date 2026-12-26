import { describe, expect, it } from 'vitest'
import type { Category, Crop } from '../crops/cropsApi'
import { ALL_CATEGORIES, cropRows, cropsPerCategory } from './cropRows'
import type { CropLine, Totals } from './overviewApi'

/** All names and figures are made up. */
const cabbages: Category = { id: 'cabbages', name: 'Kål' }
const roots: Category = { id: 'roots', name: 'Rodfrugter' }
const salads: Category = { id: 'salads', name: 'Salat' }
const categories = [cabbages, roots, salads]

function crop(id: string, name: string, categoryId: string, variety?: string): Crop {
  return { id, name, variety, categoryId, containerIds: [], archived: false }
}

const kale = crop('kale', 'Grønkål', 'cabbages', 'Red Russian')
const sprouts = crop('sprouts', 'Rosenkål', 'cabbages')
const carrot = crop('carrot', 'Gulerod', 'roots')
const spinach = crop('spinach', 'Spinat', 'salads', 'Matador')
const crops = new Map([kale, sprouts, carrot, spinach].map((c) => [c.id, c]))

function totals(netGrams: number): Totals {
  return {
    weighings: 1,
    netGrams,
    amount: 0,
    missingPriceWeighings: 0,
    missingPriceGrams: 0,
  }
}

function line(cropId: string): CropLine {
  return {
    cropId,
    customers: [{ customerId: 'restaurant-a', totals: totals(1_000) }],
    total: totals(1_000),
  }
}

const lines = [line('spinach'), line('carrot'), line('sprouts'), line('kale')]

function names(query = '', categoryId = ALL_CATEGORIES) {
  return cropRows(lines, crops, categories, query, categoryId).map((row) => row.crop?.name)
}

describe('cropRows (US-OV-02)', () => {
  it('AC1: sorts by category as in Indstillinger, then by crop', () => {
    expect(names()).toEqual(['Grønkål', 'Rosenkål', 'Gulerod', 'Spinat'])
  })

  it('AC1: keeps each crop’s totals per customer', () => {
    const [first] = cropRows(lines, crops, categories, '', ALL_CATEGORIES)
    expect(first.cells.get('restaurant-a')?.netGrams).toBe(1_000)
    expect(first.total.netGrams).toBe(1_000)
  })

  it('AC2: the category «Kål» shows only cabbages', () => {
    expect(names('', 'cabbages')).toEqual(['Grønkål', 'Rosenkål'])
  })

  it('AC3: «spin» finds Spinat', () => {
    expect(names('spin')).toEqual(['Spinat'])
  })

  it('AC3: the search ignores letter case and matches the variety too', () => {
    expect(names('GRØN')).toEqual(['Grønkål'])
    expect(names('  matador ')).toEqual(['Spinat'])
    expect(names('red russian')).toEqual(['Grønkål'])
  })

  it('AC2 and AC3: search and category narrow the list together', () => {
    expect(names('kål', 'cabbages')).toEqual(['Grønkål', 'Rosenkål'])
    expect(names('spin', 'cabbages')).toEqual([])
  })

  it('counts the period’s crops per category for the filter', () => {
    expect(cropsPerCategory(lines, crops)).toEqual(
      new Map([
        ['salads', 1],
        ['roots', 1],
        ['cabbages', 2],
      ]),
    )
  })
})
