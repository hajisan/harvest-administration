import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import {
  attempt,
  attemptSave,
  madeBy,
  SAVE_TIMEOUT_MS,
  type ApiResult,
  type CommonFailure,
  type SaveResult,
} from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Weighing = components['schemas']['WeighingResponse']
export type WeighingInput = components['schemas']['WeighingRequest']
export type MissingPriceCrop = components['schemas']['MissingPriceCropResponse']
export type MissingPriceWeighing = components['schemas']['MissingPriceWeighingResponse']
export type WeighingCorrection = components['schemas']['WeighingCorrectionRequest']
export type WeighingChange = components['schemas']['WeighingChangeResponse']
export type WeighingValues = components['schemas']['WeighingValuesResponse']

/**
 * Why resolving a weighing's price failed. A 409 means the weighing is no longer missing a price,
 * or, for the valid price, that the crop has no price on its day.
 */
export type ResolveFailure = CommonFailure | 'not-missing'

/** Why a weighing request failed. A 409 means the crop or the customer has been archived. */
export type WeighingsFailure = CommonFailure | 'archived'

/**
 * Why correcting, deleting or restoring a weighing failed (US-VE-02). A 409 means the weighing was
 * deleted or restored in the meantime, a new crop or customer is archived, or the order line of a
 * weighing to restore is no longer harvested. A 403 means a gardener tried a weighing that is not
 * from today or yesterday.
 */
export type ChangeFailure = CommonFailure | 'conflict'

/**
 * Weighings registered at the scale (US-VE-01). Only gardeners register and read them, and only
 * administrators resolve the ones missing a price (US-VE-03). The tare and
 * the price per kg are copied onto the weighing by the API, which also works out the net weight.
 * Gardeners correct, delete and restore today's and yesterday's weighings, and read their history
 * (US-VE-02).
 */
export function createWeighingsApi(client: Client<paths>) {
  return {
    // A list never answers 409, so it has only the common failures.
    onDay: (day: string): Promise<ApiResult<Weighing[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/weighings', { params: { query: { day } } })),

    /**
     * Registers a weighing. Sent again with the same key after a lost answer, the server answers
     * the weighing it saved the first time (US-OF-01 AC2). `registeredBy` is who made it.
     */
    register: (
      weighing: WeighingInput,
      registeredBy?: string,
    ): Promise<SaveResult<Weighing, WeighingsFailure>> =>
      attemptSave(
        () =>
          client.POST('/api/v1/weighings', {
            params: madeBy(registeredBy),
            body: weighing,
            signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
          }),
        'archived',
      ),

    /** The weighings missing a price, grouped by crop (US-VE-03). Only administrators. */
    missingPrices: (): Promise<ApiResult<MissingPriceCrop[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/weighings/missing-price')),

    /** Marks a weighing missing a price free on purpose, or undoes it. Only administrators. */
    setFree: (id: string, free: boolean): Promise<ApiResult<Weighing, ResolveFailure>> =>
      attempt(
        () =>
          client.PUT('/api/v1/weighings/{id}/free', { params: { path: { id } }, body: { free } }),
        'not-missing',
      ),

    /** Gives a weighing missing a price the price already valid on its day. Only administrators. */
    useValidPrice: (id: string): Promise<ApiResult<Weighing, ResolveFailure>> =>
      attempt(
        () => client.POST('/api/v1/weighings/{id}/valid-price', { params: { path: { id } } }),
        'not-missing',
      ),

    /**
     * Corrects the crop, customer, container, number or gross weight (US-VE-02 AC1). It has no key:
     * every value is sent, so sent again after a lost answer it changes nothing and adds nothing to
     * the history.
     */
    correct: (
      id: string,
      correction: WeighingCorrection,
      registeredBy?: string,
    ): Promise<SaveResult<Weighing, ChangeFailure>> =>
      attemptSave(
        () =>
          client.PUT('/api/v1/weighings/{id}', {
            params: { path: { id }, ...madeBy(registeredBy) },
            body: correction,
            signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
          }),
        'conflict',
      ),

    /** Deletes a weighing, so it no longer counts. It is kept and can be restored (AC2). */
    remove: (id: string, registeredBy?: string): Promise<SaveResult<null, ChangeFailure>> =>
      attemptSave(async () => {
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        const { response } = await client.DELETE('/api/v1/weighings/{id}', {
          params: { path: { id }, ...madeBy(registeredBy) },
        })
        return { data: response.ok ? null : undefined, response }
      }, 'conflict'),

    /** Undoes a deletion, so the weighing counts again (AC4). */
    restore: (id: string): Promise<ApiResult<Weighing, ChangeFailure>> =>
      attempt(
        () => client.POST('/api/v1/weighings/{id}/restore', { params: { path: { id } } }),
        'conflict',
      ),

    /** The registration and every change after it, in order (AC3). */
    history: (id: string): Promise<ApiResult<WeighingChange[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/weighings/{id}/history', { params: { path: { id } } })),
  }
}

export type WeighingsApi = ReturnType<typeof createWeighingsApi>

export const weighingsApi = createWeighingsApi(apiClient)
