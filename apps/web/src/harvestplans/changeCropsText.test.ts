import { describe, expect, it } from 'vitest'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import {
  canUseContainer,
  changeButtonText,
  changedText,
  notChangedText,
  notUsableText,
  orderedText,
  removedText,
} from './changeCropsText'
import type { HarvestPlanItemStatus } from './harvestPlansApi'

const crate: Container = { id: 'crate', name: 'Kasse', icon: 'CRATE', tareGrams: 900 }
const containers = new Map([['crate', crate]])
const threeCrates = { containerCount: 3, containerId: 'crate' }

const crop = (name: string): Crop => ({
  id: name,
  name,
  categoryId: 'all',
  containerIds: ['crate'],
  archived: false,
})
const crops = ['Grønkål', 'Dild', 'Spinat', 'Rucola', 'Porre'].map(crop)

describe('what happens to how many crops (US-HL-04)', () => {
  it.each<[HarvestPlanItemStatus, string]>([
    ['NEW', 'Sæt 12 afgrøder til Ny'],
    ['IN_SEASON', 'Sæt 12 afgrøder i sæson'],
    ['LAST_TIME', 'Sæt 12 afgrøder til Sidste gang'],
    ['PAUSE', 'Sæt 12 afgrøder på pause'],
    ['FINISHED', 'Sæt 12 afgrøder til Slut'],
  ])('is on the button for %s', (status, text) => {
    expect(changeButtonText(12, { status }, containers)).toBe(text)
  })

  it('has the quantity, and one crop in the singular', () => {
    expect(changeButtonText(10, threeCrates, containers)).toBe('Sæt 10 afgrøder til 3 × kasse')
    expect(changeButtonText(1, threeCrates, containers)).toBe('Sæt 1 afgrøde til 3 × kasse')
  })

  it('is confirmed in the same words, with the name of a single crop', () => {
    expect(changedText(crops, { status: 'PAUSE' }, containers)).toBe('5 afgrøder er sat på pause')
    expect(changedText(crops.slice(0, 1), threeCrates, containers)).toBe(
      'Grønkål er sat til 3 × kasse',
    )
  })
})

describe('crops that cannot use the container (US-HL-04 AC2)', () => {
  it('are found by the same rule as in the API, also an unlinked container the crop has', () => {
    const item = { id: 'i', cropId: 'Dild', status: 'NEW' as const }
    const dill = crop('Dild')
    expect(canUseContainer(dill, item, 'crate')).toBe(true)
    expect(canUseContainer(dill, item, 'tub')).toBe(false)
    expect(canUseContainer(dill, { ...item, containerCount: 1, containerId: 'tub' }, 'tub')).toBe(
      true,
    )
  })

  it('are all named, before and after saving', () => {
    expect(notUsableText(crops, crate)).toBe(
      '5 af de valgte kan ikke bruge kasse og ændres ikke: grønkål, dild, spinat, rucola og porre.',
    )
    expect(notChangedText(crops.slice(1, 3), crate)).toBe(
      'Dild og spinat kan ikke bruge kasse og er ikke ændret.',
    )
  })
})

describe('ordered crops (US-HL-04)', () => {
  it('are counted, with at most three names', () => {
    expect(orderedText(crops.slice(0, 1), null)).toBe('1 af de valgte er bestilt: grønkål.')
    expect(orderedText(crops, { status: 'IN_SEASON' })).toBe(
      '5 af de valgte er bestilt: grønkål, dild, spinat og 2 andre.',
    )
  })

  it('keep their orders on pause, when finished and with another quantity', () => {
    expect(orderedText(crops.slice(0, 1), { status: 'PAUSE' })).toContain(
      'Bestillingerne bliver stående og skal stadig høstes.',
    )
    expect(orderedText(crops.slice(0, 1), { status: 'FINISHED' })).toContain('bliver stående')
    expect(orderedText(crops.slice(0, 1), threeCrates)).toContain('Bestillingerne ændres ikke')
  })
})

describe('crops removed meanwhile (US-HL-04)', () => {
  it('are named with how many are still chosen', () => {
    expect(removedText(crops.slice(2, 3), 4)).toBe(
      'Ingen afgrøder er ændret. Spinat er fjernet fra høstlisten i mellemtiden. De 4 andre er stadig valgt.',
    )
    expect(removedText(crops.slice(2, 3), 1)).toContain('Den anden er stadig valgt.')
    expect(removedText(crops.slice(2, 3), 0)).toBe(
      'Ingen afgrøder er ændret. Spinat er fjernet fra høstlisten i mellemtiden.',
    )
  })
})
