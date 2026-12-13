import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type OrderWeek = components['schemas']['OrderWeekResponse']
export type OrderDay = components['schemas']['OrderDayResponse']
export type OrderCrop = components['schemas']['OrderCropResponse']
export type OrderLine = components['schemas']['OrderLineResponse']
/** One of the kitchen's own lines in a cell, as it is saved. */
export type OrderLineInput = components['schemas']['OrderLineRequest']

/**
 * Why a request failed. `forbidden` when reading the week means the kitchen user is not linked to
 * a customer that can order (US-BE-01 AC7, AC15). A 409 when saving means the day is over or the
 * crop can no longer be ordered.
 */
export type OrdersFailure = CommonFailure | 'conflict'

export type OrdersResult<T> = ApiResult<T, OrdersFailure>

/** The kitchens' orders from the week's harvest plan (US-BE-01). Only kitchens use them. */
export function createOrdersApi(client: Client<paths>) {
  return {
    /** The week's days, the plan's crops with both kitchens' lines, and what is delivered so far. */
    week: (isoYear: number, isoWeek: number): Promise<OrdersResult<OrderWeek>> =>
      attempt(() =>
        client.GET('/api/v1/orders/weeks/{isoYear}/{isoWeek}', {
          params: { path: { isoYear, isoWeek } },
        }),
      ),

    /**
     * Sets the kitchen's own lines for a crop on a day. Lines without an id are added, and own lines
     * left out are cancelled. Answers the crop's row with both kitchens' lines.
     */
    saveCell: (
      itemId: string,
      day: string,
      lines: OrderLineInput[],
    ): Promise<OrdersResult<OrderCrop>> =>
      attempt(
        () =>
          client.PUT('/api/v1/orders/items/{itemId}/days/{day}', {
            params: { path: { itemId, day } },
            body: { lines },
          }),
        'conflict',
      ),
  }
}

export type OrdersApi = ReturnType<typeof createOrdersApi>

export const ordersApi = createOrdersApi(apiClient)
