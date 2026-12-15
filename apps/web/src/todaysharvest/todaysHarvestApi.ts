import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type TodaysHarvest = components['schemas']['TodaysHarvestResponse']
export type HarvestLine = components['schemas']['TodaysHarvestLineResponse']

/** Why a request failed. A 409 when marking means the line is not for today or yesterday. */
export type TodaysHarvestFailure = CommonFailure | 'day-closed'

/**
 * Today's harvest (US-DH-01): the kitchens' order lines for a day, which the gardener marks
 * harvested. Only gardeners use it.
 */
export function createTodaysHarvestApi(client: Client<paths>) {
  return {
    /** Every customer's lines for the day on the device, and the next day with lines. */
    onDay: (day: string): Promise<ApiResult<TodaysHarvest, CommonFailure>> =>
      attempt(() => client.GET('/api/v1/todays-harvest', { params: { query: { day } } })),

    /** Marks the line harvested, or undoes the mark. Answers the line as it is now. */
    setHarvested: (
      lineId: string,
      harvested: boolean,
    ): Promise<ApiResult<HarvestLine, TodaysHarvestFailure>> =>
      attempt(
        () =>
          client.PUT('/api/v1/todays-harvest/lines/{lineId}/harvested', {
            params: { path: { lineId } },
            body: { harvested },
          }),
        'day-closed',
      ),
  }
}

export type TodaysHarvestApi = ReturnType<typeof createTodaysHarvestApi>

export const todaysHarvestApi = createTodaysHarvestApi(apiClient)
