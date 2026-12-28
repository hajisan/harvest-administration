import { useCallback, useEffect, useMemo, useRef, useState, type ReactNode } from 'react'
import {
  authApi as defaultAuthApi,
  type AuthApi,
  type CurrentUser,
  type PasswordChangeResult,
} from './authApi'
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
 *
 * The answer on start can come after the user has logged in or out. It is then about who was logged
 * in before that, so it is ignored, whatever it says (#183).
 */
export function AuthProvider({ children, api = defaultAuthApi }: Props) {
  const store = useDeviceStore()
  const [user, setUser] = useState<CurrentUser | null | undefined>(undefined)
  const [notice, setNotice] = useState<LogoutNotice | null>(null)
  const [passwordUncertain, setPasswordUncertain] = useState(false)
  const startAnswerIsOld = useRef(false)

  useEffect(() => {
    let cancelled = false
    void api.currentUser().then(async (answer) => {
      if (startAnswerIsOld.current) return
      if (answer !== 'unreachable') void rememberUser(store, answer)
      const current = answer === 'unreachable' ? await lastUser(store) : answer
      // Asked again, because the user can log in while the device looks up the last gardener.
      if (!cancelled && !startAnswerIsOld.current) setUser(current)
    })
    return () => {
      cancelled = true
    }
  }, [api, store])

  /** Login, logout and an ended session: from now on this is who is logged in, here and on the device. */
  const changeUser = useCallback(
    (changed: CurrentUser | null) => {
      startAnswerIsOld.current = true
      void rememberUser(store, changed)
      setUser(changed)
    },
    [store],
  )

  const logIn = useCallback(
    async (email: string, password: string) => {
      const result = await api.logIn(email, password)
      if (result.ok) {
        changeUser(result.user)
        setNotice(null)
        setPasswordUncertain(false)
      }
      return result
    },
    [api, changeUser],
  )

  const logOut = useCallback(async () => {
    await api.logOut()
    changeUser(null)
  }, [api, changeUser])

  const sessionEnded = useCallback(
    (reason: LogoutNotice) => {
      changeUser(null)
      setNotice(reason)
    },
    [changeUser],
  )

  const userId = user?.id
  const changePassword = useCallback(
    async (currentPassword: string, newPassword: string): Promise<PasswordChangeResult> => {
      // Another tab may have logged in as someone else, and then these are not their passwords.
      const loggedIn = await api.currentUser()
      if (loggedIn === 'unreachable') return { ok: false, reason: 'unavailable' }
      const result: PasswordChangeResult =
        loggedIn?.id === userId
          ? await api.changePassword(currentPassword, newPassword)
          : { ok: false, reason: 'session-ended' }
      if (result.ok) {
        changeUser(result.user)
        setPasswordUncertain(false)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else if (result.reason === 'no-answer') setPasswordUncertain(true)
      return result
    },
    [api, userId, changeUser, sessionEnded],
  )

  const state = useMemo<AuthState>(
    () => ({ user, logIn, changePassword, logOut, sessionEnded, notice, passwordUncertain }),
    [user, logIn, changePassword, logOut, sessionEnded, notice, passwordUncertain],
  )

  return <AuthContext value={state}>{children}</AuthContext>
}
