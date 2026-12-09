import type { Crop } from './cropsApi'

/** How a crop is shown everywhere: "Grønkål, Red Russian", or only the name without a variety. */
export function cropLabel(crop: Pick<Crop, 'name' | 'variety'>): string {
  return crop.variety ? `${crop.name}, ${crop.variety}` : crop.name
}

/** "Uge 30–48", or nothing when no weeks are expected. */
export function weeksLabel(crop: Pick<Crop, 'expectedFromWeek' | 'expectedToWeek'>): string | null {
  if (crop.expectedFromWeek === undefined || crop.expectedToWeek === undefined) return null
  return `Uge ${crop.expectedFromWeek}–${crop.expectedToWeek}`
}

/** Sorted by name and then variety, as the API sorts them. */
export function byCropLabel(a: Crop, b: Crop): number {
  return (
    a.name.localeCompare(b.name, 'da', { sensitivity: 'base' }) ||
    (a.variety ?? '').localeCompare(b.variety ?? '', 'da', { sensitivity: 'base' })
  )
}
