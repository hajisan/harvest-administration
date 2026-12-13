/**
 * The fractions a container can count as of another container (US-BE-01 AC14, D9 in
 * docs/design/data-model.md). Thirds are stored with three decimals, as the API allows.
 */
export const fractionChoices: readonly { value: number; label: string }[] = [
  { value: 0.25, label: '¼' },
  { value: 0.333, label: '⅓' },
  { value: 0.5, label: '½' },
  { value: 0.667, label: '⅔' },
  { value: 0.75, label: '¾' },
  { value: 2, label: '2' },
]

/** Close enough to count as the same fraction, so 0.999 from three thirds reads as 1. */
const TOLERANCE = 0.005

const glyphs: readonly { value: number; glyph: string }[] = [
  { value: 0.25, glyph: '¼' },
  { value: 1 / 3, glyph: '⅓' },
  { value: 0.5, glyph: '½' },
  { value: 2 / 3, glyph: '⅔' },
  { value: 0.75, glyph: '¾' },
]

/**
 * A number of containers as the kitchens read it: "½", "1½", "2", and otherwise a Danish decimal
 * with one decimal, "0,7". Used for fractions and for what is left to order.
 */
export function fractionLabel(amount: number): string {
  const whole = Math.floor(amount + TOLERANCE)
  const rest = amount - whole
  if (Math.abs(rest) < TOLERANCE) return String(whole)
  const glyph = glyphs.find((candidate) => Math.abs(candidate.value - rest) < TOLERANCE)?.glyph
  if (glyph) return whole === 0 ? glyph : `${whole}${glyph}`
  return amount.toLocaleString('da-DK', { maximumFractionDigits: 1 })
}
