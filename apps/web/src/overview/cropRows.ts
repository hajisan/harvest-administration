import { byCropLabel, cropLabel } from '../crops/cropText'
import type { Category, Crop } from '../crops/cropsApi'
import type { CropLine, Totals } from './overviewApi'

/** The filter's value when every category is shown. */
export const ALL_CATEGORIES = 'all'

/** One line of the crop table: the crop, its totals per customer id, and its total. */
export interface CropRow {
  cropId: string
  /** Undefined only if the crop is missing from the crop list, which the API never does. */
  crop: Crop | undefined
  cells: ReadonlyMap<string, Totals>
  total: Totals
}

/**
 * The period's crops as the table shows them (US-OV-02): sorted by category as in Indstillinger,
 * then by name and variety, and narrowed to one category (AC2) and to the crops whose name or
 * variety contains the search, whatever the letter case (AC3).
 */
export function cropRows(
  lines: readonly CropLine[],
  crops: ReadonlyMap<string, Crop>,
  categories: readonly Category[],
  query: string,
  categoryId: string,
): CropRow[] {
  const needle = query.trim().toLocaleLowerCase('da')
  const categoryOrder = new Map(categories.map((category, index) => [category.id, index]))
  const orderOf = (crop: Crop | undefined) =>
    (crop && categoryOrder.get(crop.categoryId)) ?? categories.length
  return lines
    .map((line) => ({
      cropId: line.cropId,
      crop: crops.get(line.cropId),
      cells: new Map(line.customers.map((cell) => [cell.customerId, cell.totals])),
      total: line.total,
    }))
    .filter(({ crop }) => categoryId === ALL_CATEGORIES || crop?.categoryId === categoryId)
    .filter(
      ({ crop }) => !needle || (crop && cropLabel(crop).toLocaleLowerCase('da').includes(needle)),
    )
    .sort(
      (a, b) =>
        orderOf(a.crop) - orderOf(b.crop) ||
        (a.crop && b.crop ? byCropLabel(a.crop, b.crop) : a.crop ? -1 : b.crop ? 1 : 0),
    )
}

/** How many of the period's crops are in each category, for the filter's labels. */
export function cropsPerCategory(
  lines: readonly CropLine[],
  crops: ReadonlyMap<string, Crop>,
): Map<string, number> {
  const counts = new Map<string, number>()
  for (const line of lines) {
    const categoryId = crops.get(line.cropId)?.categoryId
    if (categoryId) counts.set(categoryId, (counts.get(categoryId) ?? 0) + 1)
  }
  return counts
}
