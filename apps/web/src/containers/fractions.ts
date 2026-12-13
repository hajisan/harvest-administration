/** An exact fraction as the API stores it: 1 and 3 for a third. */
export interface Fraction {
  numerator: number
  denominator: number
}

/**
 * The fractions a container can count as of another container (US-BE-01 AC14, D9 in
 * docs/design/data-model.md), as the administrator chooses them.
 */
export const fractionChoices: readonly (Fraction & { label: string })[] = [
  { numerator: 1, denominator: 4, label: '¼' },
  { numerator: 1, denominator: 3, label: '⅓' },
  { numerator: 1, denominator: 2, label: '½' },
  { numerator: 2, denominator: 3, label: '⅔' },
  { numerator: 3, denominator: 4, label: '¾' },
  { numerator: 2, denominator: 1, label: '2' },
]

/** The part below 1 that has a glyph of its own, by its reduced numerator and denominator. */
const glyphs: Readonly<Record<string, string>> = {
  '1/4': '¼',
  '1/3': '⅓',
  '1/2': '½',
  '2/3': '⅔',
  '3/4': '¾',
}

/** Whether two fractions are the same number, also when one of them is not reduced. */
export function sameFraction(a: Fraction, b: Fraction): boolean {
  return a.numerator * b.denominator === b.numerator * a.denominator
}

/**
 * A number of containers as the kitchens read it: "½", "1½", "2", and otherwise a Danish decimal
 * with one decimal, "0,7". The fraction is exact, so 3/3 is "1". Used for fractions and for what is
 * left to order.
 */
export function fractionLabel({ numerator, denominator }: Fraction): string {
  const sign = numerator * denominator < 0 ? '-' : ''
  const top = Math.abs(numerator)
  const bottom = Math.abs(denominator)
  const whole = Math.floor(top / bottom)
  const rest = top % bottom
  if (rest === 0) return `${sign}${whole}`
  const divisor = greatestCommonDivisor(rest, bottom)
  const glyph = glyphs[`${rest / divisor}/${bottom / divisor}`]
  if (glyph) return `${sign}${whole === 0 ? '' : whole}${glyph}`
  return (numerator / denominator).toLocaleString('da-DK', { maximumFractionDigits: 1 })
}

function greatestCommonDivisor(a: number, b: number): number {
  return b === 0 ? a : greatestCommonDivisor(b, a % b)
}
