import { apiClient } from '../api/client'
import type { components, paths } from '../api/schema'
import type { Client } from 'openapi-fetch'

export type CurrentUser = components['schemas']['CurrentUserResponse']
export type Role = CurrentUser['roles'][number]

/** Why a login failed. The API never says whether the e-mail exists, so neither does this. */
export type LoginFailure = 'wrong-credentials' | 'blocked' | 'unavailable'

export type LoginResult = { ok: true; user: CurrentUser } | { ok: false; reason: LoginFailure }

/** Login, logout and the current user against the API's session endpoints (ADR-0006). */
export function createAuthApi(client: Client<paths>) {
  return {
    /** The logged-in user, or null if there is no session (or the API cannot be reached). */
    async currentUser(): Promise<CurrentUser | null> {
      try {
        const { data } = await client.GET('/api/v1/auth/me')
        return data ?? null
      } catch {
        return null
      }
    },

    async logIn(email: string, password: string): Promise<LoginResult> {
      try {
        const { data, response } = await client.POST('/api/v1/auth/login', {
          body: { email, password },
        })
        if (data) return { ok: true, user: data }
        if (response.status === 401) return { ok: false, reason: 'wrong-credentials' }
        if (response.status === 429) return { ok: false, reason: 'blocked' }
        return { ok: false, reason: 'unavailable' }
      } catch {
        return { ok: false, reason: 'unavailable' }
      }
    },

    /** Ends the session on the server. Rejects if that could not be confirmed. */
    async logOut(): Promise<void> {
      const { response } = await client.POST('/api/v1/auth/logout')
      if (!response.ok) throw new Error(`Logout failed with status ${response.status}`)
    },
  }
}

export type AuthApi = ReturnType<typeof createAuthApi>

export const authApi = createAuthApi(apiClient)
