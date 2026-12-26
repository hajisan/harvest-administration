import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Customer = components['schemas']['CustomerResponse']
export type CustomerInput = components['schemas']['CustomerRequest']

/**
 * Why a customer request failed. A 409 means another customer has the name, another active
 * customer has the tag's colour, or the organisation already has eight active customers (US-MD-07).
 */
export type CustomersFailure = CommonFailure | CustomersConflict

type CustomersConflict = 'name-taken' | 'colour-taken' | 'too-many'

export type CustomersResult<T> = ApiResult<T, CustomersFailure>

/** The API's texts for the colour conflicts, in apps/api CustomerService. */
const COLOUR_TAKEN = 'Another active customer has this tag colour'
const TOO_MANY_ACTIVE = 'The organisation already has eight active customers. Archive one first'

function conflictOf(detail: string | undefined): CustomersConflict {
  if (detail === COLOUR_TAKEN) return 'colour-taken'
  if (detail === TOO_MANY_ACTIVE) return 'too-many'
  return 'name-taken'
}

/**
 * Every request answers with the same failure type, so callers can handle them alike. The 409s
 * are told apart by the API's text.
 */
async function request<T>(
  send: () => Promise<{ data?: T; error?: { detail?: string }; response: Response }>,
): Promise<CustomersResult<T>> {
  let detail: string | undefined
  const result = await attempt(async () => {
    const answer = await send()
    detail = answer.error?.detail
    return answer
  }, 'name-taken')
  return result.ok || result.reason !== 'name-taken'
    ? result
    : { ok: false, reason: conflictOf(detail) }
}

/** Customers (US-MD-02) and their tags (US-MD-07). Every role reads them, only administrators change them. */
export function createCustomersApi(client: Client<paths>) {
  return {
    /** The customers that can be chosen, or all of them with `includeArchived`. */
    list: (includeArchived = false): Promise<ApiResult<Customer[], CommonFailure>> =>
      // A list never answers 409, so it has only the common failures.
      attempt(() => client.GET('/api/v1/customers', { params: { query: { includeArchived } } })),

    create: (customer: CustomerInput) =>
      request<Customer>(() => client.POST('/api/v1/customers', { body: customer })),

    change: (id: string, customer: CustomerInput) =>
      request(() =>
        client.PUT('/api/v1/customers/{id}', { params: { path: { id } }, body: customer }),
      ),

    archive: (id: string) =>
      request(() => client.POST('/api/v1/customers/{id}/archive', { params: { path: { id } } })),

    restore: (id: string) =>
      request(() => client.POST('/api/v1/customers/{id}/restore', { params: { path: { id } } })),
  }
}

export type CustomersApi = ReturnType<typeof createCustomersApi>

export const customersApi = createCustomersApi(apiClient)
