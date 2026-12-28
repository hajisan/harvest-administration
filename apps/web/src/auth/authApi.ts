import { SAVE_TIMEOUT_MS } from '../api/attempt'
import { apiClient } from '../api/client'
import type { components, paths } from '../api/schema'
import type { Client } from 'openapi-fetch'

export type CurrentUser = components['schemas']['CurrentUserResponse']
export type Role = CurrentUser['roles'][number]

/**
 * Why a login failed. The API never says whether the e-mail exists, so neither does this. `refused`
 * means that the CSRF token was not accepted, also not a new one: the password was never checked, and
 * it does not count as a failed login.
 */
export type LoginFailure = 'wrong-credentials' | 'blocked' | 'refused' | 'unavailable'

export type LoginResult = { ok: true; user: CurrentUser } | { ok: false; reason: LoginFailure }

/**
 * Why choosing a new password failed. `wrong-current` counts as a failed login on the server, so
 * enough of them give `blocked`. `session-ended` means the API answered 401. `unavailable` means
 * that there was no connection, so nothing was sent. `no-answer` means that it was sent, but nobody
 * knows whether the password was changed.
 */
export type PasswordChangeFailure =
  'wrong-current' | 'invalid' | 'blocked' | 'session-ended' | 'unavailable' | 'no-answer'

export type PasswordChangeResult =
  { ok: true; user: CurrentUser } | { ok: false; reason: PasswordChangeFailure }

function loginFailure(status: number): LoginFailure {
  if (status === 401) return 'wrong-credentials'
  if (status === 429) return 'blocked'
  if (status === 403) return 'refused'
  return 'unavailable'
}

function passwordChangeFailure(status: number): PasswordChangeFailure {
  if (status === 422) return 'wrong-current'
  if (status === 400) return 'invalid'
  if (status === 429) return 'blocked'
  if (status === 401) return 'session-ended'
  return 'no-answer'
}

/**
 * Login, logout, the current user and choosing a new password against the API's session endpoints
 * (ADR-0006).
 */
export function createAuthApi(client: Client<paths>) {
  /**
   * The logged-in user, null if there is no session, or `unreachable` if the API did not answer.
   * No connection is not the same as logged out: weighings can still be registered (US-OF-02).
   * After an answer there is a CSRF cookie: the API sets one if the request had none.
   */
  async function currentUser(): Promise<CurrentUser | null | 'unreachable'> {
    try {
      const { data, response } = await client.GET('/api/v1/auth/me', {
        // Chromium holds back a request while the same address is being asked, in case the answer can
        // be shared through its cache. A login would then wait for the slow first answer (#183).
        cache: 'no-store',
        signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
      })
      if (data) return data
      return response.status === 401 ? null : 'unreachable'
    } catch {
      return 'unreachable'
    }
  }

  return {
    currentUser,

    /**
     * Logs in. A 403 means that the CSRF token was missing or had just been replaced, e.g. because
     * the login was sent before the first answer from the API (#183). Then it is sent once more with
     * the token the browser has after asking again, and never a third time.
     */
    async logIn(email: string, password: string): Promise<LoginResult> {
      const send = () => client.POST('/api/v1/auth/login', { body: { email, password } })
      try {
        let answer = await send()
        if (answer.response.status === 403) {
          if ((await currentUser()) === 'unreachable') return { ok: false, reason: 'unavailable' }
          answer = await send()
        }
        if (answer.data) return { ok: true, user: answer.data }
        return { ok: false, reason: loginFailure(answer.response.status) }
      } catch {
        return { ok: false, reason: 'unavailable' }
      }
    },

    /**
     * Replaces the user's password, e.g. a temporary one from an administrator (US-AU-03). On
     * success the session continues, and the returned user no longer has to change password.
     *
     * An error from the server, a lost answer or a timeout is `no-answer`: the server may have
     * changed the password before it went wrong (US-AU-05).
     */
    async changePassword(
      currentPassword: string,
      newPassword: string,
    ): Promise<PasswordChangeResult> {
      try {
        const { data, response } = await client.PUT('/api/v1/auth/password', {
          body: { currentPassword, newPassword },
          signal: AbortSignal.timeout(SAVE_TIMEOUT_MS),
        })
        if (data) return { ok: true, user: data }
        return { ok: false, reason: passwordChangeFailure(response.status) }
      } catch {
        return { ok: false, reason: 'no-answer' }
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
