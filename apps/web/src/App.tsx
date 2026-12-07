import { Navigate, Route, Routes } from 'react-router'
import type { AuthApi } from './auth/authApi'
import { useAuth } from './auth/AuthContext'
import { AuthProvider } from './auth/AuthProvider'
import { RequireLogin } from './auth/RequireLogin'
import { RequireRole } from './auth/RequireRole'
import { paths, startPageFor } from './auth/startPage'
import { AppLayout } from './pages/AppLayout'
import { LoginPage } from './pages/LoginPage'
import { GardenerStartPage, KitchenStartPage, NoRolePage } from './pages/StartPages'
import { UsersPage } from './pages/UsersPage'
import type { UsersApi } from './users/usersApi'

interface Props {
  /** Replaced in tests. */
  authApi?: AuthApi
  usersApi?: UsersApi
}

export default function App({ authApi, usersApi }: Props) {
  return (
    <AuthProvider api={authApi}>
      <Routes>
        <Route path={paths.login} element={<LoginPage />} />
        <Route element={<RequireLogin />}>
          <Route element={<AppLayout />}>
            <Route path={paths.gardener} element={<GardenerStartPage />} />
            <Route path={paths.kitchen} element={<KitchenStartPage />} />
            <Route element={<RequireRole role="ADMIN" />}>
              <Route path={paths.admin} element={<UsersPage api={usersApi} />} />
            </Route>
            <Route path={paths.noRole} element={<NoRolePage />} />
          </Route>
        </Route>
        <Route path="*" element={<Home />} />
      </Routes>
    </AuthProvider>
  )
}

/** `/` and unknown paths: the start page when logged in, otherwise login. */
function Home() {
  const { user } = useAuth()
  if (user === undefined) return <p className="loading">Indlæser …</p>
  return <Navigate to={user ? startPageFor(user.roles) : paths.login} replace />
}
