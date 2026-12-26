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

export type TodaysHarvest = components['schemas']['TodaysHarvestResponse']
export type HarvestLine = components['schemas']['TodaysHarvestLineResponse']
/** A harvested line as Vejning weighs it, with how much of it is weighed (US-VE-04). */
export type ToWeighLine = components['schemas']['ToWeighLineResponse']
export type WeighingOnLine = components['schemas']['WeighingOnLineResponse']
export type LineWeighingInput = components['schemas']['LineWeighingRequest']
export type LineWeighed = components['schemas']['LineWeighingResponse']

/**
 * Why a request failed. A 409 when marking means the line is not for today or yesterday, or that it
 * has weighings and stays harvested.
 */
export type TodaysHarvestFailure = CommonFailure | 'day-closed'

/**
 * Why weighing on a line or closing it failed. A 409 means the line is no longer harvested, is
 * closed, has no weighings to close, or is not for today or yesterday.
 */
export type LineFailure = CommonFailure | 'line-changed'

/** Why a weighing on a line was not saved. The line can also be weighed in full already. */
export type LineWeighingFailure = LineFailure | 'line-weighed'

/** The API's text for the 409 on a line that is weighed in full (TodaysHarvestService). */
const LINE_WEIGHED = 'The line is weighed in full'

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

    /** The day's harvested lines that are not weighed in full (US-VE-04). */
    toWeigh: (day: string): Promise<ApiResult<ToWeighLine[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/todays-harvest/to-weigh', { params: { query: { day } } })),

    /**
     * Weighs on a harvested line. The crop, the customer and the day are the line's. Sent again
     * with the same key after a lost answer, the server answers the weighing it saved the first
     * time (US-OF-01 AC2). `registeredBy` is who made it.
     */
    weighLine: async (
      lineId: string,
      weighing: LineWeighingInput,
      registeredBy?: string,
    ): Promise<SaveResult<LineWeighed, LineWeighingFailure>> => {
      let detail: string | undefined
      const result = await attemptSave(async () => {
        const answer = await client.POST('/api/v1/todays-harvest/lines/{lineId}/weighings', {
          params: { path: { lineId }, ...madeBy(registeredBy) },
          body: weighing,
          signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
        })
        detail = answer.error?.detail
        return answer
      }, 'line-changed')
      return !result.ok && result.status === 409 && detail === LINE_WEIGHED
        ? { ...result, reason: 'line-weighed' }
        : result
    },

    /** Closes a partly weighed line, so it counts as weighed, or reopens it. */
    setClosed: (lineId: string, closed: boolean): Promise<ApiResult<ToWeighLine, LineFailure>> =>
      attempt(
        () =>
          client.PUT('/api/v1/todays-harvest/lines/{lineId}/closed', {
            params: { path: { lineId } },
            body: { closed },
          }),
        'line-changed',
      ),
  }
}

export type TodaysHarvestApi = ReturnType<typeof createTodaysHarvestApi>

export const todaysHarvestApi = createTodaysHarvestApi(apiClient)
