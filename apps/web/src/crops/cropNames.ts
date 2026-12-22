import type { Crop } from './cropsApi'
import { cropInSentence, cropLabel } from './cropText'

/** How many crops a short message names before it counts the rest. */
export const NAMED = 3

/**
 * "Grønkål", "Grønkål og dild", "Grønkål, dild, spinat og 2 andre". `inside` a sentence the first
 * name has a small letter too. Without `most` every crop is named.
 */
export function cropNames(
  crops: readonly Crop[],
  { inside = false, most = Infinity }: { inside?: boolean; most?: number } = {},
): string {
  const named = crops
    .slice(0, most)
    .map((crop, i) => (i === 0 && !inside ? cropLabel(crop) : cropInSentence(crop)))
  const others = crops.length - named.length
  if (others > 0) return `${named.join(', ')} og ${others === 1 ? '1 anden' : `${others} andre`}`
  const last = named.pop()
  return named.length > 0 ? `${named.join(', ')} og ${last}` : `${last ?? ''}`
}
