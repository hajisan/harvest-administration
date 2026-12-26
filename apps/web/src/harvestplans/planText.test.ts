import { describe, expect, it } from 'vitest'
import type { Container } from '../containers/containersApi'
import { harvestsNothing, quantityLabel } from './planText'

const crate: Container = { id: 'crate', name: 'Kasse', icon: 'CRATE', tareGrams: 900 }
const containers = new Map([[crate.id, crate]])

describe('harvest plan texts (US-HL-01)', () => {
  it('writes a quantity as number × container, with the container in lower case', () => {
    expect(quantityLabel({ containerCount: 3, containerId: 'crate' }, containers)).toBe('3 × kasse')
  })

  it('writes a missing quantity as a dash, never as an empty cell', () => {
    expect(quantityLabel({}, containers)).toBe('–')
    expect(quantityLabel({ containerCount: 2, containerId: 'unknown' }, containers)).toBe('–')
  })

  it('knows that paused and finished crops are not harvested', () => {
    expect(harvestsNothing('PAUSE')).toBe(true)
    expect(harvestsNothing('FINISHED')).toBe(true)
    expect(harvestsNothing('LAST_TIME')).toBe(false)
  })
})
