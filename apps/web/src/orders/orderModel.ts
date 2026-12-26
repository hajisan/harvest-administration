import type { Container } from '../containers/containersApi'
import type { Category, Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import type { OrderCrop, OrderDay, OrderLine } from './ordersApi'

/** Crops, categories, containers and customers the week's rows point at, read once. */
export interface MasterData {
  crops: ReadonlyMap<string, Crop>
  categories: readonly Category[]
  containers: ReadonlyMap<string, Container>
  customers: ReadonlyMap<string, Customer>
}

/** The crops of one category, as on the spreadsheet: grouped, and sorted by name. */
export interface CropGroup {
  category: Category
  crops: OrderCrop[]
}

export function nameOf(crop: OrderCrop, master: MasterData): string {
  const known = master.crops.get(crop.cropId)
  return known ? cropLabel(known) : '–'
}

/** The week's crops in the categories' order, each category sorted by crop name. */
export function groupByCategory(crops: readonly OrderCrop[], master: MasterData): CropGroup[] {
  const byName = (a: OrderCrop, b: OrderCrop) =>
    nameOf(a, master).localeCompare(nameOf(b, master), 'da', { sensitivity: 'base' })
  return master.categories
    .map((category) => ({
      category,
      crops: crops
        .filter((crop) => master.crops.get(crop.cropId)?.categoryId === category.id)
        .sort(byName),
    }))
    .filter((group) => group.crops.length > 0)
}

/** The lines in one cell: the crop on the day, the kitchen's own apart from the other kitchens'. */
export function cellLines(
  crop: OrderCrop,
  date: string,
  ownCustomerId: string,
): { own: OrderLine[]; others: OrderLine[] } {
  const lines = crop.lines.filter((line) => line.deliveryDate === date)
  return {
    own: lines.filter((line) => line.customerId === ownCustomerId),
    others: lines.filter((line) => line.customerId !== ownCustomerId),
  }
}

/**
 * Whether the kitchen can open the cell: the day is open, and the crop can be ordered or the
 * kitchen has lines there it may cancel (decided on US-BE-01).
 */
export function canOpen(crop: OrderCrop, day: OrderDay, ownCustomerId: string): boolean {
  if (!day.open) return false
  return crop.orderable || cellLines(crop, day.date, ownCustomerId).own.length > 0
}

/** From this many crops to harvest, a day is busy for the gardeners (US-BE-02 AC3). */
export const BUSY_FROM = 10
/** The busy bar is full at this many crops to harvest. */
export const BUSY_FULL_AT = 30

/**
 * How many crops are to be harvested on each of the days, for both kitchens together (US-BE-02
 * AC3): each crop counts once per kitchen, however many containers of it the kitchen has ordered.
 * The week's lines from the API leave out cancelled ones, so they never count.
 */
export function toHarvestByDay(
  crops: readonly OrderCrop[],
  dates: readonly string[],
): Map<string, number> {
  const toHarvest = new Map(dates.map((date) => [date, new Set<string>()]))
  for (const crop of crops) {
    for (const line of crop.lines) {
      toHarvest.get(line.deliveryDate)?.add(`${line.customerId} ${crop.cropId}`)
    }
  }
  return new Map([...toHarvest].map(([date, kitchenCrops]) => [date, kitchenCrops.size]))
}

export function isBusy(toHarvest: number): boolean {
  return toHarvest >= BUSY_FROM
}

/** The busy bar's width in percent: full at 30, and never beyond. */
export function busyPercent(toHarvest: number): number {
  return Math.round((Math.min(toHarvest, BUSY_FULL_AT) / BUSY_FULL_AT) * 100)
}

/** The other customers with lines in the week, for the legend. */
export function otherCustomers(
  crops: readonly OrderCrop[],
  ownCustomerId: string,
  master: MasterData,
): Customer[] {
  const ids = new Set(
    crops.flatMap((crop) =>
      crop.lines.filter((line) => line.customerId !== ownCustomerId).map((line) => line.customerId),
    ),
  )
  return [...ids].flatMap((id) => {
    const customer = master.customers.get(id)
    return customer ? [customer] : []
  })
}
