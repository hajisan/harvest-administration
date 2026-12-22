import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authApi as defaultAuthApi, type AuthApi, type CurrentUser } from './authApi'
import { useDeviceStore } from '../offline/DeviceStoreContext'
import { lastUser, rememberUser } from '../offline/lastUser'
import { AuthContext, type AuthState, type LogoutNotice } from './AuthContext'

interface Props {
  children: ReactNode
  /** Replaced in tests. */
  api?: AuthApi
}

/**
 * Knows who is logged in. Asks the API once on start, then follows login and logout. Without a
 * connection on start, the last gardener on the device is shown (US-OF-02). When the connection
 * returns, the offline queue asks the API, which has the last word.
 */
export function AuthProvider({ children, api = defaultAuthApi }: Props) {
  const store = useDeviceStore()
  const [user, setUser] = useState<CurrentUser | null | undefined>(undefined)
  const [notice, setNotice] = useState<LogoutNotice | null>(null)

  useEffect(() => {
    let cancelled = false
    void api.currentUser().then(async (answer) => {
      if (answer !== 'unreachable') void rememberUser(store, answer)
      const current = answer === 'unreachable' ? await lastUser(store) : answer
      if (!cancelled) setUser(current)
    })
    return () => {
      cancelled = true
    }
  }, [api, store])

  const logIn = useCallback(
    async (email: string, password: string) => {
      const result = await api.logIn(email, password)
      if (result.ok) {
        void rememberUser(store, result.user)
        setUser(result.user)
        setNotice(null)
      }
      return result
    },
    [api, store],
  )

  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string) => {
      const result = await api.changePassword(currentPassword, newPassword)
      if (result.ok) {
        void rememberUser(store, result.user)
        setUser(result.user)
      } else if (result.reason === 'session-ended') {
        void rememberUser(store, null)
        setUser(null)
        setNotice('session-ended')
      }
      return result
    },
    [api, store],
  )

  const logOut = useCallback(async () => {
    await api.logOut()
    void rememberUser(store, null)
    setUser(null)
  }, [api, store])

  const sessionEnded = useCallback(
    (reason: LogoutNotice) => {
      void rememberUser(store, null)
      setUser(null)
      setNotice(reason)
    },
    [store],
  )

  const state = useMemo<AuthState>(
    () => ({ user, logIn, changePassword, logOut, sessionEnded, notice }),
    [user, logIn, changePassword, logOut, sessionEnded, notice],
  )

  return <AuthContext value={state}>{children}</AuthContext>
}
