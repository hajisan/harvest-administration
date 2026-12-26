import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type CropPrice = components['schemas']['CropPriceResponse']
export type CropPriceInput = components['schemas']['CropPriceRequest']
export type NewPricePeriodInput = components['schemas']['NewPricePeriodRequest']

/** Why a price request failed. A 409 means the crop already has a price from that week. */
export type PricesFailure = CommonFailure | 'overlap'

export type PricesResult<T> = ApiResult<T, PricesFailure>

/**
 * Default prices per kg for every customer (US-PR-01). Every role reads them, only administrators
 * change them. Every price carries its period both as dates and as ISO weeks, worked out by the
 * API, so the app does no ISO week arithmetic itself.
 */
export function createPricesApi(client: Client<paths>) {
  return {
    // A list never answers 409, so it has only the common failures.
    list: (): Promise<ApiResult<CropPrice[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/crop-prices')),

    create: (price: CropPriceInput): Promise<PricesResult<CropPrice>> =>
      attempt(() => client.POST('/api/v1/crop-prices', { body: price }), 'overlap'),

    /**
     * Starts a new price period from Monday of a week with one price per crop (US-PR-06). All
     * prices are saved or none, and a 409 means a crop already has a price from that week.
     */
    startPeriod: (period: NewPricePeriodInput): Promise<PricesResult<CropPrice[]>> =>
      attempt(() => client.POST('/api/v1/crop-prices/new-period', { body: period }), 'overlap'),

    changePrice: (id: string, pricePerKg: number): Promise<PricesResult<CropPrice>> =>
      attempt(() =>
        client.PUT('/api/v1/crop-prices/{id}', {
          params: { path: { id } },
          body: { pricePerKg },
        }),
      ),

    remove: (id: string): Promise<PricesResult<null>> =>
      attempt(async () => {
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        const { response } = await client.DELETE('/api/v1/crop-prices/{id}', {
          params: { path: { id } },
        })
        return { data: response.ok ? null : undefined, response }
      }),
  }
}

export type PricesApi = ReturnType<typeof createPricesApi>

export const pricesApi = createPricesApi(apiClient)
