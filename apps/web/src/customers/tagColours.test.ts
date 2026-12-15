import { describe, expect, it } from 'vitest'
import { discClass, firstFreeColour, tagClass, tagColourName, tagColours } from './tagColours'

describe('tag colours (US-MD-07)', () => {
  it('AC1: has the eight colours of the design system in its order', () => {
    expect(tagColours.map((colour) => colour.name)).toEqual([
      'Blåbær',
      'Kobber',
      'Hindbær',
      'Fjord',
      'Lyng',
      'Muld',
      'Himmel',
      'Solsikke',
    ])
  })

  it("AC1: draws a colour with the design system's classes", () => {
    expect(tagClass('HINDBAER')).toBe('hv-cust-hindbaer')
    expect(discClass('BLAABAER')).toBe('hv-disc-blaabaer')
    expect(tagColourName('KOBBER')).toBe('Kobber')
  })

  it('AC2: offers the first colour no other active customer has, as the API gives it', () => {
    expect(firstFreeColour([])).toBe('BLAABAER')
    expect(firstFreeColour(['BLAABAER', 'HINDBAER'])).toBe('KOBBER')
  })

  it('AC4: has no colour left when all eight are taken', () => {
    expect(firstFreeColour(tagColours.map((colour) => colour.key))).toBeUndefined()
  })
})
