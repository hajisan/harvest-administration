import { byCropLabel } from '../crops/cropText'
import type { Category, Crop } from '../crops/cropsApi'
import type { StatementLine } from './statementsApi'

/** One line of the statement table: the crop, undefined only if it is missing from the list. */
export interface StatementRow {
  key: string
  crop: Crop | undefined
  line: StatementLine
}

const statusOrder: Record<StatementLine['priceStatus'], number> = { PRICED: 0, FREE: 1, MISSING: 2 }

/**
 * The statement's lines as the table shows them (US-MO-01): sorted by category as in Indstillinger,
 * then by name and variety as on Overblik, and a crop's lines from the lowest price, then the
 * weighings marked free and last those missing a price. A crop with two prices is two lines (AC3).
 */
export function statementRows(
  lines: readonly StatementLine[],
  crops: ReadonlyMap<string, Crop>,
  categories: readonly Category[],
): StatementRow[] {
  const categoryOrder = new Map(categories.map((category, index) => [category.id, index]))
  const orderOf = (crop: Crop | undefined) =>
    (crop && categoryOrder.get(crop.categoryId)) ?? categories.length
  return lines
    .map((line) => ({
      key: `${line.cropId} ${line.priceStatus} ${line.pricePerKg ?? ''}`,
      crop: crops.get(line.cropId),
      line,
    }))
    .sort(
      (a, b) =>
        orderOf(a.crop) - orderOf(b.crop) ||
        (a.crop && b.crop ? byCropLabel(a.crop, b.crop) : a.crop ? -1 : b.crop ? 1 : 0) ||
        a.line.cropId.localeCompare(b.line.cropId) ||
        statusOrder[a.line.priceStatus] - statusOrder[b.line.priceStatus] ||
        Number(a.line.pricePerKg ?? 0) - Number(b.line.pricePerKg ?? 0),
    )
}
