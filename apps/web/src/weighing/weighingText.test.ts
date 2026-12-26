import { describe, expect, it } from 'vitest'
import {
  closeFailureText,
  containersLeft,
  containersText,
  notWeighedTitle,
  orderedCountText,
  partlyWeighedText,
} from './weighingText'

const crate = { name: 'Kasse' }
const containers = new Map([['crate', crate]])

/** A line ordered as 3 crates with the given number of crates weighed. */
function ordered3(numerator: number, denominator = 1) {
  return { containerCount: 3, weighed: { numerator, denominator } }
}

describe('a harvested line in Vejning (US-VE-04)', () => {
  it('AC2: says how much of the ordered container is weighed', () => {
    expect(partlyWeighedText(ordered3(2))).toBe('Vejet 2 af 3')
    expect(partlyWeighedText(ordered3(1, 2))).toBe('Vejet ½ af 3')
    expect(partlyWeighedText(ordered3(5, 2))).toBe('Vejet 2½ af 3')
  })

  it('AC2: says «Delvist vejet» when what is weighed cannot be counted in the ordered container', () => {
    expect(partlyWeighedText(ordered3(0))).toBe('Delvist vejet')
  })

  it('starts the scale at what is left of the order in whole containers, at least one', () => {
    expect(containersLeft(ordered3(0))).toBe(3)
    expect(containersLeft(ordered3(2))).toBe(1)
    expect(containersLeft(ordered3(1, 2))).toBe(3)
    expect(containersLeft(ordered3(4))).toBe(1)
  })

  it('says what was ordered, and what is weighed once something is', () => {
    expect(orderedCountText(ordered3(0))).toBe('Bestilt 3')
    expect(orderedCountText(ordered3(2))).toBe('Bestilt 3, vejet 2')
  })

  it('writes containers as «antal × ental», and a weighing without one as «Ingen beholder»', () => {
    expect(containersText(2, 'crate', containers)).toBe('2 × kasse')
    expect(containersText(0, undefined, containers)).toBe('Ingen beholder')
    expect(containersText(1, 'unknown', containers)).toBe('–')
  })

  it('AC3: names the situation in the leave dialog, in singular and plural', () => {
    expect(notWeighedTitle(1)).toBe('1 høstet vare er ikke vejet')
    expect(notWeighedTitle(3)).toBe('3 høstede varer er ikke vejet')
  })

  it('says what did not happen when a line is not closed or reopened', () => {
    expect(closeFailureText('Linjen med spinat til Restaurant A', true, 'unavailable')).toBe(
      'Linjen med spinat til Restaurant A er ikke afsluttet. Der er ingen forbindelse. Tryk igen, når der er forbindelse.',
    )
    expect(closeFailureText('Linjen med spinat til Restaurant A', false, 'unavailable')).toMatch(
      /^Linjen med spinat til Restaurant A er stadig afsluttet\./,
    )
  })
})
