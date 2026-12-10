import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type Customer = components['schemas']['CustomerResponse']
export type CustomerInput = components['schemas']['CustomerRequest']

/** Why a customer request failed. A 409 means another customer has the name. */
export type CustomersFailure = CommonFailure | 'name-taken'

export type CustomersResult<T> = ApiResult<T, CustomersFailure>

/** Every request answers with the same failure type, so callers can handle them alike. */
function request<T>(
  send: () => Promise<{ data?: T; response: Response }>,
  conflict?: 'name-taken',
): Promise<CustomersResult<T>> {
  return attempt(send, conflict)
}

/** Customers (US-MD-02). Every role reads them, only administrators change them. */
export function createCustomersApi(client: Client<paths>) {
  return {
    /** The customers that can be chosen, or all of them with `includeArchived`. */
    list: (includeArchived = false) =>
      request<Customer[]>(() =>
        client.GET('/api/v1/customers', { params: { query: { includeArchived } } }),
      ),

    create: (customer: CustomerInput) =>
      request<Customer>(() => client.POST('/api/v1/customers', { body: customer }), 'name-taken'),

    change: (id: string, customer: CustomerInput) =>
      request(
        () => client.PUT('/api/v1/customers/{id}', { params: { path: { id } }, body: customer }),
        'name-taken',
      ),

    archive: (id: string) =>
      request(() => client.POST('/api/v1/customers/{id}/archive', { params: { path: { id } } })),

    restore: (id: string) =>
      request(() => client.POST('/api/v1/customers/{id}/restore', { params: { path: { id } } })),
  }
}

export type CustomersApi = ReturnType<typeof createCustomersApi>

export const customersApi = createCustomersApi(apiClient)
