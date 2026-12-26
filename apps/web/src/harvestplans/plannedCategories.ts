import type { Category } from '../crops/cropsApi'
import type { MasterData } from './AddCrops'
import type { HarvestPlan } from './harvestPlansApi'

/** The category filter's value for all categories. */
export const ALL_CATEGORIES = ''

/** The categories that have crops on the plan, with the number of crops, in the farm's order. */
export function plannedCategories(
  plan: HarvestPlan,
  master: MasterData,
): { category: Category; count: number }[] {
  return master.categories
    .map((category) => ({
      category,
      count: plan.items.filter((item) => master.crops.get(item.cropId)?.categoryId === category.id)
        .length,
    }))
    .filter(({ count }) => count > 0)
}
