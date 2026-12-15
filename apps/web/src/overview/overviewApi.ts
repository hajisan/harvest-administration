import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type OverviewTotals = components['schemas']['OverviewTotalsResponse']
export type CustomerTotals = components['schemas']['CustomerTotalsResponse']
export type Totals = components['schemas']['TotalsResponse']

/** The overview for administrators: kg and kr. per customer in a period (US-OV-01). */
export function createOverviewApi(client: Client<paths>) {
  return {
    /** From one ISO day to another, both included. It never answers 409. */
    totals: (from: string, to: string): Promise<ApiResult<OverviewTotals, CommonFailure>> =>
      attempt(() => client.GET('/api/v1/overview/totals', { params: { query: { from, to } } })),
  }
}

export type OverviewApi = ReturnType<typeof createOverviewApi>

export const overviewApi = createOverviewApi(apiClient)
