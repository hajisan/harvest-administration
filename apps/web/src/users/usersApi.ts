import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import { attempt, type ApiResult, type CommonFailure } from '../api/attempt'
import type { components, paths } from '../api/schema'

export type User = components['schemas']['UserResponse']
export type NewUser = components['schemas']['CreateUserRequest']
type Role = User['roles'][number]

/**
 * Why a user request failed. The 409s are named after what each request conflicts with.
 * `last-admin` means the change would leave the farm without an active administrator (#91).
 */
export type UsersFailure =
  | CommonFailure
  | 'email-taken'
  | 'own-admin-access'
  | 'last-admin'
  | 'own-password'
  | 'cannot-link-customer'

export type UsersResult<T> = ApiResult<T, UsersFailure>

/** The API's text for the last administrator, in apps/api LastActiveAdminException. */
const LAST_ACTIVE_ADMIN = 'The organisation must keep at least one active administrator'

/** Every request answers with the same failure type, so callers can handle them alike. */
function request<T>(
  send: () => Promise<{ data?: T; response: Response }>,
  conflict?: UsersFailure,
): Promise<UsersResult<T>> {
  return attempt(send, conflict)
}

/**
 * A request that removes a user's admin access. Its 409 means either an administrator acting on
 * themselves or the last active administrator, told apart by the API's text.
 */
async function adminAccessRequest<T>(
  send: () => Promise<{ data?: T; error?: { detail?: string }; response: Response }>,
): Promise<UsersResult<T>> {
  let detail: string | undefined
  const result = await attempt(async () => {
    const answer = await send()
    detail = answer.error?.detail
    return answer
  }, 'own-admin-access')
  return !result.ok && result.reason === 'own-admin-access' && detail === LAST_ACTIVE_ADMIN
    ? { ok: false, reason: 'last-admin' }
    : result
}

/** User administration for administrators (US-AU-02, US-AU-03). */
export function createUsersApi(client: Client<paths>) {
  return {
    list: () => request(() => client.GET('/api/v1/users')),

    create: (user: NewUser) =>
      request(() => client.POST('/api/v1/users', { body: user }), 'email-taken'),

    changeRoles: (id: string, roles: Role[]) =>
      adminAccessRequest(() =>
        client.PUT('/api/v1/users/{id}/roles', { params: { path: { id } }, body: { roles } }),
      ),

    changeActive: (id: string, active: boolean) =>
      adminAccessRequest(() =>
        client.PUT('/api/v1/users/{id}/active', { params: { path: { id } }, body: { active } }),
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
