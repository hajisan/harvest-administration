import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import {
  leftOutText,
  lineState,
  lineStateText,
  periodDraft,
  pricesToSave,
  saveLabel,
  savedText,
} from './newPeriodDraft'
import type { CropPrice } from './pricesApi'

function crop(id: string, name: string): Crop {
  return { id, name, categoryId: 'leaves', containerIds: [], archived: false }
}

const spinach = crop('spinach', 'Spinat')
const kale = crop('kale', 'Grønkål')
const chard = crop('chard', 'Bladbede')
const beet = crop('beet', 'Rødbede')

function price(
  cropId: string,
  pricePerKg: number,
  validFrom: string,
  fromWeek: number,
  to?: { validTo: string; toWeek: number },
): CropPrice {
  return {
    id: `${cropId}-${fromWeek}`,
    cropId,
    validFrom,
    fromYear: 2026,
    fromWeek,
    pricePerKg,
    ...(to ? { validTo: to.validTo, toYear: 2026, toWeek: to.toWeek } : {}),
  }
}

/** Week 30 of 2026 starts on Monday 20 July, so the copied prices are those of Sunday 19 July. */
const prices: CropPrice[] = [
  price('spinach', 100, '2026-05-11', 20),
  // Kale's price ends the day before week 30 and no new one follows.
  price('kale', 40, '2026-05-11', 20, { validTo: '2026-07-19', toWeek: 29 }),
  price('beet', 30, '2026-05-11', 20, { validTo: '2026-07-19', toWeek: 29 }),
  price('beet', 35, '2026-07-20', 30),
]

const draft = periodDraft([spinach, kale, chard, beet], prices, 2026, 30)
const spinachLine = draft.lines.find((line) => line.crop.id === 'spinach')!
const kaleLine = draft.lines.find((line) => line.crop.id === 'kale')!

describe('copying the previous period (US-PR-06)', () => {
  it('AC1: copies to every crop the price it has the day before Monday of the new week', () => {
    expect(draft.firstDay).toBe('2026-07-20')
    expect(draft.sourceWeek).toBe(29)
    expect(draft.lines.map((line) => [line.crop.id, line.source.pricePerKg])).toEqual([
      ['spinach', 100],
      ['kale', 40],
    ])
  })

  it('leaves out a crop without a price the week before', () => {
    expect(draft.withoutPrice).toEqual([chard])
  })

  it('AC2: leaves out a crop that already has a price from the new week, which would overlap', () => {
    expect(draft.alreadyPriced).toEqual([beet])
  })

  it('says in one sentence which crops are left out and why', () => {
    expect(leftOutText(draft)).toBe(
      '1 afgrøde har ingen pris i uge 29, og 1 har allerede en pris fra uge 30. De kommer ikke med.',
    )
    expect(leftOutText({ ...draft, alreadyPriced: [] })).toBe(
      '1 afgrøde har ingen pris i uge 29. Den kommer ikke med.',
    )
    expect(leftOutText({ ...draft, withoutPrice: [], alreadyPriced: [beet, chard] })).toBe(
      '2 afgrøder har allerede en pris fra uge 30. De kommer ikke med.',
    )
    expect(leftOutText({ ...draft, withoutPrice: [], alreadyPriced: [] })).toBeNull()
  })

  it('copies the source week across the new year', () => {
    const january = periodDraft([spinach], [price('spinach', 100, '2026-05-11', 20)], 2027, 1)
    expect(january.firstDay).toBe('2027-01-04')
    expect(january.sourceWeek).toBe(53)
    expect(january.lines).toHaveLength(1)
  })
})

describe('changing single prices before saving (US-PR-06 AC1)', () => {
  it('AC1: an unchanged price that continues does not get a new period', () => {
    expect(lineState(spinachLine, undefined)).toBe('continues')
    expect(lineState(spinachLine, '100')).toBe('continues')
    expect(lineState(spinachLine, '100,00')).toBe('continues')
    expect(pricesToSave([spinachLine], { spinach: '100' })).toEqual([])
  })

  it('AC1: a changed price is saved with the typed price', () => {
    expect(lineState(spinachLine, '120,50')).toBe('changed')
    expect(pricesToSave([spinachLine], { spinach: '120,50' })).toEqual([
      { cropId: 'spinach', pricePerKg: 120.5 },
    ])
  })

  it('copies an unchanged price that ends the day before, so the crop keeps a price', () => {
    expect(lineState(kaleLine, undefined)).toBe('ends')
    expect(pricesToSave([kaleLine], {})).toEqual([{ cropId: 'kale', pricePerKg: 40 }])
  })

  it('saves nothing for a price it cannot read', () => {
    expect(lineState(spinachLine, '12.345')).toBe('invalid')
    expect(pricesToSave([spinachLine, kaleLine], { spinach: 'abc' })).toEqual([
      { cropId: 'kale', pricePerKg: 40 },
    ])
  })

  it('says on line 2 what happens to the price', () => {
    expect(lineStateText(spinachLine, 'continues')).toBe('Fortsætter, 100 kr. pr. kg')
    expect(lineStateText(spinachLine, 'changed')).toBe('Ændret fra 100 kr. pr. kg')
    expect(lineStateText(kaleLine, 'ends')).toBe('Slutter uge 29, kopieres')
  })

  it('counts only the prices that are saved on the button and in the toast', () => {
    expect(saveLabel(5, 30)).toBe('Gem 5 priser fra uge 30')
    expect(saveLabel(1, 30)).toBe('Gem 1 pris fra uge 30')
    expect(savedText(5, 30)).toBe('5 priser er gemt fra uge 30')
    expect(savedText(1, 30)).toBe('1 pris er gemt fra uge 30')
  })
})
