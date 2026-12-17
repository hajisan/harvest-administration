import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type DeliveryFeeRate = components['schemas']['DeliveryFeeRateResponse']
export type DeliveryFee = components['schemas']['DeliveryFeeResponse']

/**
 * Why setting or removing a fee failed. A 409 means the customer cannot be charged a delivery fee,
 * or no amount is valid on the day.
 */
export type DeliveryFeeFailure = CommonFailure | 'conflict'

/**
 * The delivery fee (US-PR-07): the amount from a date, which only administrators read and set, and
 * the fee per customer and day, set in Vejning and ticked on the monthly statement.
 */
export function createDeliveryFeesApi(client: Client<paths>) {
  return {
    /** The amounts in date order. */
    rates: () => attempt<DeliveryFeeRate[]>(() => client.GET('/api/v1/delivery-fee-rates')),

    /** Sets the amount from a date, e.g. "2026-12-01", and answers with every amount. */
    setRate: (validFrom: string, amount: number) =>
      attempt<DeliveryFeeRate[]>(() =>
        client.PUT('/api/v1/delivery-fee-rates/{validFrom}', {
          params: { path: { validFrom } },
          body: { amount },
        }),
      ),

    /** The customers with the fee set on the day. */
    setOn: (day: string) =>
      attempt<DeliveryFee[]>(() =>
        client.GET('/api/v1/delivery-fees', { params: { query: { day } } }),
      ),

    /** Sets or removes the fee for the customer and day. */
    change: (
      customerId: string,
      day: string,
      set: boolean,
    ): Promise<ApiResult<null, DeliveryFeeFailure>> =>
      attempt(async () => {
        const options = { params: { path: { customerId, day } } }
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        const { response } = set
          ? await client.PUT('/api/v1/delivery-fees/{customerId}/{day}', options)
          : await client.DELETE('/api/v1/delivery-fees/{customerId}/{day}', options)
        return { data: response.ok ? null : undefined, response }
      }, 'conflict'),
  }
}

export type DeliveryFeesApi = ReturnType<typeof createDeliveryFeesApi>

export const deliveryFeesApi = createDeliveryFeesApi(apiClient)
