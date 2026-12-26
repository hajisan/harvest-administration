import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, SAVE_TIMEOUT_MS, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type UnweighedLine = components['schemas']['UnweighedLineResponse']
export type UnweighedLineInput = components['schemas']['UnweighedLineRequest']
export type UnweighedLineChange = components['schemas']['UnweighedLineChangeRequest']
export type UnweighedLineSource = UnweighedLine['source']

/**
 * Why saving, changing or removing a line failed. A 409 means the customer is not invoiced or is
 * archived. A 403 means a gardener tried a day other than today or yesterday.
 */
export type UnweighedLineFailure = CommonFailure | 'conflict'

/**
 * Lines without a weighing (US-MO-04): things that are not weighed, e.g. flowers, registered by
 * the gardener on the day in Vejning and by the administrator on the monthly statement.
 */
export function createUnweighedLinesApi(client: Client<paths>) {
  return {
    /** The lines registered in Vejning on the day. A list never answers 409. */
    registeredOn: (day: string): Promise<ApiResult<UnweighedLine[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/unweighed-lines', { params: { query: { day } } })),

    /**
     * Registers a line. Sent again with the same key after a lost answer, the server answers the
     * line it saved the first time (US-OF-01), so the offline queue can send it again (US-OF-02).
     */
    register: (line: UnweighedLineInput): Promise<ApiResult<UnweighedLine, UnweighedLineFailure>> =>
      attempt(
        () =>
          client.POST('/api/v1/unweighed-lines', {
            body: line,
            signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
          }),
        'conflict',
      ),

    /**
     * Changes the customer, the text, the quantity and the price per piece. Every value is sent, so
     * it is safe to send again after a lost answer.
     */
    change: (
      id: string,
      line: UnweighedLineChange,
    ): Promise<ApiResult<UnweighedLine, UnweighedLineFailure>> =>
      attempt(
        () =>
          client.PUT('/api/v1/unweighed-lines/{id}', {
            params: { path: { id } },
            body: line,
            signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
          }),
        'conflict',
      ),

    /** Removes the line. It is kept as removed. */
    remove: (id: string): Promise<ApiResult<null, UnweighedLineFailure>> =>
      attempt(async () => {
        const { response } = await client.DELETE('/api/v1/unweighed-lines/{id}', {
          params: { path: { id } },
        })
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        return { data: response.ok ? null : undefined, response }
      }, 'conflict'),
  }
}

export type UnweighedLinesApi = ReturnType<typeof createUnweighedLinesApi>

export const unweighedLinesApi = createUnweighedLinesApi(apiClient)
