import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Weighing = components['schemas']['WeighingResponse']
export type WeighingInput = components['schemas']['WeighingRequest']

/** Why a weighing request failed. A 409 means the crop or the customer has been archived. */
export type WeighingsFailure = CommonFailure | 'archived'

export type WeighingsResult<T> = ApiResult<T, WeighingsFailure>

/**
 * Weighings registered at the scale (US-VE-01). Only gardeners register and read them. The tare and
 * the price per kg are copied onto the weighing by the API, which also works out the net weight.
 */
export function createWeighingsApi(client: Client<paths>) {
  return {
    // A list never answers 409, so it has only the common failures.
    onDay: (day: string): Promise<ApiResult<Weighing[], CommonFailure>> =>
      attempt(() => client.GET('/api/v1/weighings', { params: { query: { day } } })),

    register: (weighing: WeighingInput): Promise<WeighingsResult<Weighing>> =>
      attempt(() => client.POST('/api/v1/weighings', { body: weighing }), 'archived'),
  }
}

export type WeighingsApi = ReturnType<typeof createWeighingsApi>

export const weighingsApi = createWeighingsApi(apiClient)
