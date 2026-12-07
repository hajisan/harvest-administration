import { useCallback, useEffect, useMemo, useState, type ReactNode } from 'react'
import { authApi as defaultAuthApi, type AuthApi, type CurrentUser } from './authApi'
import { AuthContext, type AuthState, type LogoutNotice } from './AuthContext'

interface Props {
  children: ReactNode
  /** Replaced in tests. */
  api?: AuthApi
}

/** Knows who is logged in. Asks the API once on start, then follows login and logout. */
export function AuthProvider({ children, api = defaultAuthApi }: Props) {
  const [user, setUser] = useState<CurrentUser | null | undefined>(undefined)
  const [notice, setNotice] = useState<LogoutNotice | null>(null)

  useEffect(() => {
    let cancelled = false
    api.currentUser().then((current) => {
      if (!cancelled) setUser(current)
    })
    return () => {
      cancelled = true
    }
  }, [api])

  const logIn = useCallback(
    async (email: string, password: string) => {
      const result = await api.logIn(email, password)
      if (result.ok) {
        setUser(result.user)
        setNotice(null)
      }
      return result
    },
    [api],
  )

  const logOut = useCallback(async () => {
    await api.logOut()
    setUser(null)
  }, [api])

  const sessionEnded = useCallback((reason: LogoutNotice) => {
    setUser(null)
    setNotice(reason)
  }, [])

  const state = useMemo<AuthState>(
    () => ({ user, logIn, logOut, sessionEnded, notice }),
    [user, logIn, logOut, sessionEnded, notice],
  )

  return <AuthContext value={state}>{children}</AuthContext>
}
