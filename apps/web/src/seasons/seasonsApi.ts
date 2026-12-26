import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Season = components['schemas']['SeasonResponse']
export type SeasonInput = components['schemas']['SeasonRequest']

/** Why a season request failed. A 409 means another season has the name. */
export type SeasonsFailure = CommonFailure | 'name-taken'

export type SeasonsResult<T> = ApiResult<T, SeasonsFailure>

/**
 * Seasons in ISO weeks (US-MD-04). Every role reads them, only administrators change them. Every
 * answer carries the season's dates in `year`, worked out by the API, so the app does no ISO week
 * arithmetic itself.
 */
export function createSeasonsApi(client: Client<paths>) {
  return {
    list: (year: number): Promise<SeasonsResult<Season[]>> =>
      attempt(() => client.GET('/api/v1/seasons', { params: { query: { year } } })),

    create: (year: number, season: SeasonInput): Promise<SeasonsResult<Season>> =>
      attempt(
        () => client.POST('/api/v1/seasons', { params: { query: { year } }, body: season }),
        'name-taken',
      ),

    change: (year: number, id: string, season: SeasonInput): Promise<SeasonsResult<Season>> =>
      attempt(
        () =>
          client.PUT('/api/v1/seasons/{id}', {
            params: { path: { id }, query: { year } },
            body: season,
          }),
        'name-taken',
      ),

    remove: (id: string): Promise<SeasonsResult<null>> =>
      attempt(async () => {
        // A 204 has no body, which `attempt` would otherwise read as a failure.
        const { response } = await client.DELETE('/api/v1/seasons/{id}', {
          params: { path: { id } },
        })
        return { data: response.ok ? null : undefined, response }
      }),
  }
}

export type SeasonsApi = ReturnType<typeof createSeasonsApi>

export const seasonsApi = createSeasonsApi(apiClient)
