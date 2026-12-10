export const FIRST_WEEK = 1
export const LAST_WEEK = 53

/** Expected weeks as entered: both empty, or both a whole ISO week. */
export type WeeksResult =
  | { ok: true; fromWeek?: number; toWeek?: number }
  | { ok: false; reason: 'weeks-pair' | 'weeks-range' }

/**
 * Reads the two week fields. Both empty means no expected weeks. The to-week may be lower than the
 * from-week, because a season can span the year boundary.
 */
export function parseWeeks(from: string, to: string): WeeksResult {
  const fromText = from.trim()
  const toText = to.trim()
  if (!fromText && !toText) return { ok: true }
  if (!fromText || !toText) return { ok: false, reason: 'weeks-pair' }
  const fromWeek = parseWeek(fromText)
  const toWeek = parseWeek(toText)
  if (fromWeek === null || toWeek === null) return { ok: false, reason: 'weeks-range' }
  return { ok: true, fromWeek, toWeek }
}

/** A whole ISO week from 1 to 53, or null. */
export function parseWeek(text: string): number | null {
  const trimmed = text.trim()
  if (!/^\d+$/.test(trimmed)) return null
  const week = Number(trimmed)
  return week >= FIRST_WEEK && week <= LAST_WEEK ? week : null
}
