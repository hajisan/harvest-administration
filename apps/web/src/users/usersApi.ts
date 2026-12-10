import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type User = components['schemas']['UserResponse']
export type NewUser = components['schemas']['CreateUserRequest']
type Role = User['roles'][number]

/** Why a user request failed. The 409s are named after what each request conflicts with. */
export type UsersFailure =
  CommonFailure | 'email-taken' | 'own-admin-access' | 'own-password' | 'cannot-link-customer'

export type UsersResult<T> = ApiResult<T, UsersFailure>

/** Every request answers with the same failure type, so callers can handle them alike. */
function request<T>(
  send: () => Promise<{ data?: T; response: Response }>,
  conflict?: UsersFailure,
): Promise<UsersResult<T>> {
  return attempt(send, conflict)
}

/** User administration for administrators (US-AU-02, US-AU-03). */
export function createUsersApi(client: Client<paths>) {
  return {
    list: () => request(() => client.GET('/api/v1/users')),

    create: (user: NewUser) =>
      request(() => client.POST('/api/v1/users', { body: user }), 'email-taken'),

    changeRoles: (id: string, roles: Role[]) =>
      request(
        () => client.PUT('/api/v1/users/{id}/roles', { params: { path: { id } }, body: { roles } }),
        'own-admin-access',
      ),

    changeActive: (id: string, active: boolean) =>
      request(
        () =>
          client.PUT('/api/v1/users/{id}/active', { params: { path: { id } }, body: { active } }),
        'own-admin-access',
      ),

    /**
     * Links a kitchen user to the customer they order for, or removes the link with `null`. A 409
     * means the user is not a kitchen user or the customer is archived.
     */
    linkToCustomer: (id: string, customerId: string | null) =>
      request(
        () =>
          client.PUT('/api/v1/users/{id}/customer', {
            params: { path: { id } },
            body: { customerId: customerId ?? undefined },
          }),
        'cannot-link-customer',
      ),

    /** Sets a new temporary password. The user is logged out and must choose their own. */
    resetPassword: (id: string, temporaryPassword: string) =>
      request(
        () =>
          client.PUT('/api/v1/users/{id}/password', {
            params: { path: { id } },
            body: { temporaryPassword },
          }),
        'own-password',
      ),
  }
}

export type UsersApi = ReturnType<typeof createUsersApi>

export const usersApi = createUsersApi(apiClient)
