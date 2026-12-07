import { createContext, useContext } from 'react'
import type { CurrentUser, LoginResult } from './authApi'

export interface AuthState {
  /** `undefined` while the app asks the API whether a session exists. */
  user: CurrentUser | null | undefined
  logIn(email: string, password: string): Promise<LoginResult>
  /** Rejects if the server could not confirm the logout. The user then stays logged in. */
  logOut(): Promise<void>
}

export const AuthContext = createContext<AuthState | null>(null)

export function useAuth(): AuthState {
  const auth = useContext(AuthContext)
  if (!auth) throw new Error('useAuth must be used inside AuthProvider')
  return auth
}
