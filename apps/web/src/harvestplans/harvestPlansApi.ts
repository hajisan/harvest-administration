import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type HarvestPlanWeek = components['schemas']['HarvestPlanWeekResponse']
export type HarvestPlan = components['schemas']['HarvestPlanResponse']
export type HarvestPlanItem = components['schemas']['HarvestPlanItemResponse']
export type HarvestPlanItemStatus = HarvestPlanItem['status']

/**
 * Why a request failed. A 409 when creating means the week got a plan in the meantime, or that the
 * week closed while the page was open.
 */
export type HarvestPlansFailure = CommonFailure | 'conflict'

export type HarvestPlansResult<T> = ApiResult<T, HarvestPlansFailure>

/** The week's harvest plan (US-HL-01). Every role reads plans, only gardeners create them. */
export function createHarvestPlansApi(client: Client<paths>) {
  return {
    /** The week with its plan, whether it is closed, and whether a new plan would be a copy. */
    week: (isoYear: number, isoWeek: number): Promise<HarvestPlansResult<HarvestPlanWeek>> =>
      attempt(() =>
        client.GET('/api/v1/harvest-plans/weeks/{isoYear}/{isoWeek}', {
          params: { path: { isoYear, isoWeek } },
        }),
      ),

    /** A copy of the week before, or an empty plan if the week before has none. */
    create: (isoYear: number, isoWeek: number): Promise<HarvestPlansResult<HarvestPlan>> =>
      attempt(
        () => client.POST('/api/v1/harvest-plans', { body: { isoYear, isoWeek } }),
        'conflict',
      ),
  }
}

export type HarvestPlansApi = ReturnType<typeof createHarvestPlansApi>

export const harvestPlansApi = createHarvestPlansApi(apiClient)
