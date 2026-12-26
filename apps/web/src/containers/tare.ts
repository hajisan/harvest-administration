/** Matches the API's limit: heavier than any container, so a typo such as an extra zero is caught. */
export const MAX_TARE_GRAMS = 50_000

/** Whole grams from 1 to the limit, or null. Spaces and thousands separators are allowed. */
export function parseTare(text: string): number | null {
  const digits = text.replace(/[\s.]/g, '')
  if (!/^\d+$/.test(digits)) return null
  const grams = Number(digits)
  return grams >= 1 && grams <= MAX_TARE_GRAMS ? grams : null
}
