import { createContext, useContext } from 'react'
import type { CurrentUser, LoginResult, PasswordChangeResult } from './authApi'

/** Why the user was sent to the login page without logging out themselves. */
export type LogoutNotice = 'session-ended' | 'own-roles-changed'

export interface AuthState {
  /** `undefined` while the app asks the API whether a session exists. */
  user: CurrentUser | null | undefined
  logIn(email: string, password: string): Promise<LoginResult>
  /**
   * Replaces the logged-in user's password. On success the user is updated in place, so a user who
   * had a temporary password can continue without logging in again.
   *
   * The server is asked who is logged in first. Without an answer the passwords are not sent, so
   * `unavailable` always means that the password is unchanged.
   */
  changePassword(currentPassword: string, newPassword: string): Promise<PasswordChangeResult>
  /**
   * The last change of password got no answer, so either password may be the right one. Until the
   * next login or change, also on the login page: a change that went through gave the session a new
   * id this device never heard of, so the user may have to log in again.
   */
  passwordUncertain: boolean
  /** Rejects if the server could not confirm the logout. The user then stays logged in. */
  logOut(): Promise<void>
  /**
   * The server has already ended the session (it answered 401, or the user changed their own
   * roles). Forgets the user and shows the notice on the login page.
   */
  sessionEnded(notice: LogoutNotice): void
  /** Set by `sessionEnded` until the next login. */
  notice: LogoutNotice | null
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside AuthProvider')
  return auth
}
