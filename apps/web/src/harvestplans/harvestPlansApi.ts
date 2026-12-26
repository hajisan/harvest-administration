import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type HarvestPlanWeek = components['schemas']['HarvestPlanWeekResponse']
export type HarvestPlan = components['schemas']['HarvestPlanResponse']
export type HarvestPlanItem = components['schemas']['HarvestPlanItemResponse']
export type HarvestPlanItemStatus = HarvestPlanItem['status']
/**
 * What the gardener has changed on one crop: its status, its quantity (number and container together)
 * or its note, where an empty note removes it. Only that is sent, so nothing else on the crop is
 * overwritten with what an old screen shows (#175).
 */
export type HarvestPlanItemChange = components['schemas']['ChangeHarvestPlanItemRequest']

/**
 * Why a request failed. A 409 when creating means the week got a plan in the meantime, or that the
 * week closed while the page was open. When adding crops it also means that some of them are already on
 * the plan or have been archived (`AddFailure`).
 */
export type HarvestPlansFailure = CommonFailure | 'conflict'

/** A crop to add to the plan, with its status and, if known, quantity and note. */
export type NewHarvestPlanItem = components['schemas']['AddHarvestPlanItemRequest']

/** A crop that cannot be added: it is on the plan already, or it has been archived. */
export type RejectedCrop = components['schemas']['RejectedCrop']

/**
 * Why no crops were added. `rejected` is the crops that stopped it, and is empty for every other
 * reason, e.g. a conflict because the week has closed.
 */
export interface AddFailure {
  reason: HarvestPlansFailure
  rejected: RejectedCrop[]
}

export type AddItemsResult = { ok: true; value: HarvestPlanItem[] } | ({ ok: false } & AddFailure)

/**
 * What is set on several crops at once (US-HL-04): a status or a quantity. Only that is sent, so
 * nothing else on the crops is overwritten with what an old screen shows.
 */
export type HarvestPlanItemsChange =
  { status: HarvestPlanItemStatus } | { containerCount: number; containerId: string }

/** The crops as they are now, and those the API left as they were (US-HL-04 AC2). */
export type HarvestPlanItemsChanged = components['schemas']['HarvestPlanItemsChangedResponse']

/** Why no crops were changed. `removedCropIds` is those no longer on the plan, else it is empty. */
export interface ChangeItemsFailure {
  reason: HarvestPlansFailure
  removedCropIds: string[]
}

export type ChangeItemsResult =
  { ok: true; value: HarvestPlanItemsChanged } | ({ ok: false } & ChangeItemsFailure)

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

    /** Adds one or several crops at once, all or none (US-HL-07 AC4). */
    addItems: async (planId: string, items: NewHarvestPlanItem[]): Promise<AddItemsResult> => {
      let rejected: RejectedCrop[] = []
      const result = await attempt(async () => {
        const { data, error, response } = await client.POST(
          '/api/v1/harvest-plans/{planId}/items/batch',
          { params: { path: { planId } }, body: { items } },
        )
        if (response.status === 409 && error && 'crops' in error) rejected = error.crops ?? []
        return { data, response }
      }, 'conflict')
      return result.ok ? result : { ...result, rejected }
    },

    /** Sets what is in the change on a crop and leaves the rest. Answers with the crop as it is now. */
    changeItem: (
      planId: string,
      itemId: string,
      change: HarvestPlanItemChange,
    ): Promise<HarvestPlansResult<HarvestPlanItem>> =>
      attempt(
        () =>
          client.PATCH('/api/v1/harvest-plans/{planId}/items/{itemId}', {
            params: { path: { planId, itemId } },
            body: change,
          }),
        'conflict',
      ),

    /** Sets a status or a quantity on several crops at once (US-HL-04). */
    changeItems: async (
      planId: string,
      cropIds: string[],
      change: HarvestPlanItemsChange,
    ): Promise<ChangeItemsResult> => {
      let removedCropIds: string[] = []
      const result = await attempt(async () => {
        const { data, error, response } = await client.PATCH(
          '/api/v1/harvest-plans/{planId}/items/batch',
          { params: { path: { planId } }, body: { cropIds, ...change } },
        )
        if (response.status === 409 && error && 'removedCropIds' in error) {
          removedCropIds = error.removedCropIds ?? []
        }
        return { data, response }
      }, 'conflict')
      return result.ok ? result : { ...result, removedCropIds }
    },

    /** The ids of the plan's crops that kitchens have ordered (US-HL-04). */
    orderedCrops: async (planId: string): Promise<HarvestPlansResult<string[]>> => {
      const result = await attempt(() =>
        client.GET('/api/v1/harvest-plans/{planId}/ordered-crops', {
          params: { path: { planId } },
        }),
      )
      return result.ok ? { ok: true, value: result.value.cropIds } : result
    },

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
