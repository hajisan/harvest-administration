import type { components } from '../api/schema'

/** A key from the fixed palette of eight in CustomerTag, as the API stores it. */
export type TagColour = components['schemas']['CustomerResponse']['tagColour']

/** What a tag needs: the name gives the letter, the colour is the customer's own (US-MD-07). */
export interface TaggedCustomer {
  name: string
  tagColour: TagColour
}

interface PaletteColour {
  key: TagColour
  /** The colour's name in the picker: «Kobber». */
  name: string
  /** The palette key in the design system's classes, `hv-cust-<css>` and `hv-disc-<css>`. */
  css: string
}

/**
 * The palette in the design system's order, which is also the order the API gives free colours
 * in. Solsikke is last, because it is close to the warning yellow.
 */
export const tagColours: readonly PaletteColour[] = [
  { key: 'BLAABAER', name: 'Blåbær', css: 'blaabaer' },
  { key: 'KOBBER', name: 'Kobber', css: 'kobber' },
  { key: 'HINDBAER', name: 'Hindbær', css: 'hindbaer' },
  { key: 'FJORD', name: 'Fjord', css: 'fjord' },
  { key: 'LYNG', name: 'Lyng', css: 'lyng' },
  { key: 'MULD', name: 'Muld', css: 'muld' },
  { key: 'HIMMEL', name: 'Himmel', css: 'himmel' },
  { key: 'SOLSIKKE', name: 'Solsikke', css: 'solsikke' },
]

const byKey = new Map(tagColours.map((colour) => [colour.key, colour]))

/** «Kobber» for `KOBBER`. */
export function tagColourName(colour: TagColour): string {
  return byKey.get(colour)?.name ?? colour
}

/** The tag's class, `hv-cust-kobber`. */
export function tagClass(colour: TagColour): string {
  return `hv-cust-${byKey.get(colour)?.css}`
}

/** The class of a disc on its own, outside a tag: `hv-disc-kobber`. */
export function discClass(colour: TagColour): string {
  return `hv-disc-${byKey.get(colour)?.css}`
}

/** The first colour in palette order that no other active customer has, as the API gives it. */
export function firstFreeColour(taken: readonly TagColour[]): TagColour | undefined {
  return tagColours.find((colour) => !taken.includes(colour.key))?.key
}
