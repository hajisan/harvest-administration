import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'
import type { PricesFailure, PricesResult } from './pricesApi'

export type CustomerPrice = components['schemas']['CustomerPriceResponse']
export type CustomerPriceInput = components['schemas']['CustomerPriceRequest']

/**
 * A customer's own prices per kg, exceptions to the price for every customer (US-PR-03). Gardeners
 * and administrators read them, only administrators change them, and kitchens are rejected. A 409
 * on create means the customer already has a price for the crop in the period, or is archived.
 */
export function createCustomerPricesApi(client: Client<paths>) {
  return {
    list: (): Promise<ApiResult<CustomerPrice[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/customer-prices')),

    create: (price: CustomerPriceInput): Promise<PricesResult<CustomerPrice>> =>
      attempt(() => client.POST('/api/v1/customer-prices', { body: price }), 'overlap'),

    changePrice: (id: string, pricePerKg: number): Promise<PricesResult<CustomerPrice>> =>
      attempt(() =>
        client.PUT('/api/v1/customer-prices/{id}', {
          params: { path: { id } },
          body: { pricePerKg },
        }),
      ),

    remove: (id: string): Promise<ApiResult<null, PricesFailure>> =>
      attempt(async () => {
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        const { response } = await client.DELETE('/api/v1/customer-prices/{id}', {
          params: { path: { id } },
        })
        return { data: response.ok ? null : undefined, response }
      }),
  }
}

export type CustomerPricesApi = ReturnType<typeof createCustomerPricesApi>

export const customerPricesApi = createCustomerPricesApi(apiClient)
