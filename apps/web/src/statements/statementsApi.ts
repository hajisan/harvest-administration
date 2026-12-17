import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type MonthlyStatement = components['schemas']['MonthlyStatementResponse']
export type StatementLine = components['schemas']['StatementLineResponse']

/** Why a statement could not be shown. `not-invoiced` is the API's 409: the customer has none. */
export type StatementFailure = CommonFailure | 'not-invoiced'

/** The monthly statement per customer for administrators (US-MO-01). */
export function createStatementsApi(client: Client<paths>) {
  return {
    /** The customer's statement for the month, e.g. "2026-03", as it stands now. */
    statement: (
      customerId: string,
      month: string,
    ): Promise<ApiResult<MonthlyStatement, StatementFailure>> =>
      attempt(
        () =>
          client.GET('/api/v1/monthly-statements', { params: { query: { customerId, month } } }),
        'not-invoiced',
      ),
  }
}

export type StatementsApi = ReturnType<typeof createStatementsApi>

export const statementsApi = createStatementsApi(apiClient)
