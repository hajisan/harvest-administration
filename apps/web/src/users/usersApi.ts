import type { Client } from 'openapi-fetch'
import { apiClient } from '../api/client'
import type { components, paths } from '../api/schema'

export type User = components['schemas']['UserResponse']
export type NewUser = components['schemas']['CreateUserRequest']
type Role = User['roles'][number]

/**
 * Why a request failed. `session-ended` means the API answered 401: the session timed out or an
 * administrator ended it, so the user must log in again.
 */
export type UsersFailure =
  | 'email-taken'
  | 'invalid'
  | 'own-admin-access'
  | 'own-password'
  | 'not-found'
  | 'forbidden'
  | 'session-ended'
  | 'unavailable'

export type UsersResult<T> = { ok: true; value: T } | { ok: false; reason: UsersFailure }

/** Statuses that mean the same for every request. A 409 depends on the request, see the callers. */
function commonFailure(status: number): UsersFailure {
  if (status === 401) return 'session-ended'
  if (status === 403) return 'forbidden'
  if (status === 404) return 'not-found'
  if (status === 400) return 'invalid'
  return 'unavailable'
}

async function attempt<T>(
  request: () => Promise<{ data?: T; response: Response }>,
  conflict: UsersFailure = 'unavailable',
): Promise<UsersResult<T>> {
  try {
    const { data, response } = await request()
    if (data !== undefined) return { ok: true, value: data }
    return {
      ok: false,
      reason: response.status === 409 ? conflict : commonFailure(response.status),
    }
  } catch {
    return { ok: false, reason: 'unavailable' }
  }
}

/** User administration for administrators (US-AU-02, US-AU-03). */
export function createUsersApi(client: Client<paths>) {
  return {
    list: () => attempt(() => client.GET('/api/v1/users')),

    create: (user: NewUser) =>
      attempt(() => client.POST('/api/v1/users', { body: user }), 'email-taken'),

    changeRoles: (id: string, roles: Role[]) =>
      attempt(
        () => client.PUT('/api/v1/users/{id}/roles', { params: { path: { id } }, body: { roles } }),
        'own-admin-access',
      ),

    changeActive: (id: string, active: boolean) =>
      attempt(
        () =>
          client.PUT('/api/v1/users/{id}/active', { params: { path: { id } }, body: { active } }),
        'own-admin-access',
      ),

    /** Sets a new temporary password. The user is logged out and must choose their own. */
    resetPassword: (id: string, temporaryPassword: string) =>
      attempt(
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
