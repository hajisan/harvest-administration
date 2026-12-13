import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type HarvestPlanWeek = components['schemas']['HarvestPlanWeekResponse']
export type HarvestPlan = components['schemas']['HarvestPlanResponse']
export type HarvestPlanItem = components['schemas']['HarvestPlanItemResponse']
export type HarvestPlanItemStatus = HarvestPlanItem['status']
/** Status, quantity and note of a crop on the plan, sent whole each time. */
export type HarvestPlanItemInput = components['schemas']['HarvestPlanItemRequest']

/**
 * Why a request failed. A 409 when creating means the week got a plan in the meantime, or that the
 * week closed while the page was open. When adding a crop it also means that the crop is already on
 * the plan or has been archived.
 */
export type HarvestPlansFailure = CommonFailure | 'conflict'

export type HarvestPlansResult<T> = ApiResult<T, HarvestPlansFailure>

/**
 * Why removing a crop failed. A crop the kitchens have ordered cannot be removed (US-BE-01): the
 * API answers 409 with its own text, which is told apart from a closed week.
 */
export type RemoveFailure = HarvestPlansFailure | 'has-orders'

/** The API's text for a crop with orders, in apps/api HarvestPlanService. */
const CROP_HAS_ORDERS = 'The crop has orders. Set it to FINISHED instead'

/**
 * The week's harvest plan (US-HL-01) and its crops (US-HL-02). Every role reads plans, only
 * gardeners create them and change their crops.
 */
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

    /** Adds a crop with its status, quantity and note. */
    addItem: (
      planId: string,
      cropId: string,
      input: HarvestPlanItemInput,
    ): Promise<HarvestPlansResult<HarvestPlanItem>> =>
      attempt(
        () =>
          client.POST('/api/v1/harvest-plans/{planId}/items', {
            params: { path: { planId } },
            body: { cropId, ...input },
          }),
        'conflict',
      ),

    /** Sets a crop's status, quantity and note. */
    changeItem: (
      planId: string,
      itemId: string,
      input: HarvestPlanItemInput,
    ): Promise<HarvestPlansResult<HarvestPlanItem>> =>
      attempt(
        () =>
          client.PUT('/api/v1/harvest-plans/{planId}/items/{itemId}', {
            params: { path: { planId, itemId } },
            body: input,
          }),
        'conflict',
      ),

    /** Removes a crop from the plan. The API keeps it, marked deleted. */
    removeItem: async (planId: string, itemId: string): Promise<ApiResult<null, RemoveFailure>> => {
      let hasOrders = false
      const result = await attempt(async () => {
        const { error, response } = await client.DELETE(
          '/api/v1/harvest-plans/{planId}/items/{itemId}',
          { params: { path: { planId, itemId } } },
        )
        hasOrders = response.status === 409 && error?.detail === CROP_HAS_ORDERS
        return { data: response.ok ? null : undefined, response }
      }, 'conflict')
      return hasOrders ? { ok: false, reason: 'has-orders' } : result
    },
  }
}

export type HarvestPlansApi = ReturnType<typeof createHarvestPlansApi>

export const harvestPlansApi = createHarvestPlansApi(apiClient)
