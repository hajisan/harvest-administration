import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Weighing = components['schemas']['WeighingResponse']
export type WeighingInput = components['schemas']['WeighingRequest']
export type MissingPriceCrop = components['schemas']['MissingPriceCropResponse']
export type MissingPriceWeighing = components['schemas']['MissingPriceWeighingResponse']

/**
 * Why resolving a weighing's price failed. A 409 means the weighing is no longer missing a price,
 * or, for the valid price, that the crop has no price on its day.
 */
export type ResolveFailure = CommonFailure | 'not-missing'

/** Why a weighing request failed. A 409 means the crop or the customer has been archived. */
export type WeighingsFailure = CommonFailure | 'archived'

export type WeighingsResult<T> = ApiResult<T, WeighingsFailure>

/**
 * Weighings registered at the scale (US-VE-01). Only gardeners register and read them, and only
 * administrators resolve the ones missing a price (US-VE-03). The tare and
 * the price per kg are copied onto the weighing by the API, which also works out the net weight.
 */
export function createWeighingsApi(client: Client<paths>) {
  return {
    // A list never answers 409, so it has only the common failures.
    onDay: (day: string): Promise<ApiResult<Weighing[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/weighings', { params: { query: { day } } })),

    register: (weighing: WeighingInput): Promise<WeighingsResult<Weighing>> =>
      attempt(() => client.POST('/api/v1/weighings', { body: weighing }), 'archived'),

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
  }
}

export type WeighingsApi = ReturnType<typeof createWeighingsApi>

export const weighingsApi = createWeighingsApi(apiClient)
