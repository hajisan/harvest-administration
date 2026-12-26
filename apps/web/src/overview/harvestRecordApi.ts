import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type HarvestRecord = components['schemas']['HarvestRecordResponse']
export type HarvestRecordSection = components['schemas']['HarvestRecordSectionResponse']
export type HarvestRecordCrop = components['schemas']['HarvestRecordCropResponse']

/** The harvest record for the organic inspection, for administrators (US-OV-05). */
export function createHarvestRecordApi(client: Client<paths>) {
  return {
    /** From one ISO day to another, both included. It never answers 409. */
    record: (from: string, to: string): Promise<ApiResult<HarvestRecord, CommonFailure>> =>
      attempt(() =>
        client.GET('/api/v1/overview/harvest-record', { params: { query: { from, to } } }),
      ),
  }
}

export type HarvestRecordApi = ReturnType<typeof createHarvestRecordApi>

export const harvestRecordApi = createHarvestRecordApi(apiClient)
