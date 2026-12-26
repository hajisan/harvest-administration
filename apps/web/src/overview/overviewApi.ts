import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type OverviewTotals = components['schemas']['OverviewTotalsResponse']
export type CustomerTotals = components['schemas']['CustomerTotalsResponse']
export type Totals = components['schemas']['TotalsResponse']
export type CropTotals = components['schemas']['CropTotalsResponse']
export type CropLine = components['schemas']['CropLineResponse']

/** The overview for administrators: kg and kr. per customer (US-OV-01) and per crop (US-OV-02). */
export function createOverviewApi(client: Client<paths>) {
  return {
    /** From one ISO day to another, both included. It never answers 409. */
    totals: (from: string, to: string): Promise<ApiResult<OverviewTotals, CommonFailure>> =>
      attempt(() => client.GET('/api/v1/overview/totals', { params: { query: { from, to } } })),

    /** The crops weighed from one ISO day to another, per customer and in total. */
    crops: (from: string, to: string): Promise<ApiResult<CropTotals, CommonFailure>> =>
      attempt(() => client.GET('/api/v1/overview/crops', { params: { query: { from, to } } })),
  }
}

export type OverviewApi = ReturnType<typeof createOverviewApi>

export const overviewApi = createOverviewApi(apiClient)
