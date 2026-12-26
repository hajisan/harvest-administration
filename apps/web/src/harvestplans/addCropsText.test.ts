import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import { cropCount, newPlanItem, rejectedText } from './addCropsText'
import type { RejectedCrop } from './harvestPlansApi'

const crops = new Map<string, Crop>(
  ['Grønkål', 'Dild', 'Spinat', 'Rucola', 'Porre'].map((name) => [
    name,
    { id: name, name, categoryId: 'all', containerIds: ['crate'], archived: false },
  ]),
)

function rejected(reason: RejectedCrop['reason'], ...cropIds: string[]): RejectedCrop[] {
  return cropIds.map((cropId) => ({ cropId, reason }))
}

describe('what a new crop gets on the plan (US-HL-07)', () => {
  it('is new and has no quantity, whatever containers it has', () => {
    expect(newPlanItem('kale')).toEqual({ cropId: 'kale', status: 'NEW' })
  })
})

describe('the number of crops', () => {
  it('is in the singular for one', () => {
    expect(cropCount(1)).toBe('1 afgrøde')
    expect(cropCount(5)).toBe('5 afgrøder')
  })
})

describe('why no crops were added (US-HL-07 AC4)', () => {
  it('names a crop on the plan and says that the rest are still chosen', () => {
    expect(rejectedText(rejected('ON_PLAN', 'Grønkål'), crops, 4)).toBe(
      'Ingen afgrøder er tilføjet. Grønkål står allerede på høstlisten. De 4 andre er stadig valgt.',
    )
  })

  it('tells archived crops apart from those on the plan', () => {
    expect(
      rejectedText([...rejected('ON_PLAN', 'Grønkål'), ...rejected('ARCHIVED', 'Dild')], crops, 1),
    ).toBe(
      'Ingen afgrøder er tilføjet. Grønkål står allerede på høstlisten. Dild er arkiveret. Den anden er stadig valgt.',
    )
  })

  it('names at most three crops and counts the others', () => {
    expect(rejectedText(rejected('ON_PLAN', 'Grønkål', 'Dild'), crops, 0)).toBe(
      'Ingen afgrøder er tilføjet. Grønkål og dild står allerede på høstlisten.',
    )
    expect(rejectedText(rejected('ON_PLAN', ...crops.keys()), crops, 0)).toBe(
      'Ingen afgrøder er tilføjet. Grønkål, dild, spinat og 2 andre står allerede på høstlisten.',
    )
  })
})
