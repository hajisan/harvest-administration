import { Navigate, Route, Routes } from 'react-router'
import type { AuthApi } from './auth/authApi'
import { useAuth } from './auth/AuthContext'
import { AuthProvider } from './auth/AuthProvider'
import { RequireLogin } from './auth/RequireLogin'
import { paths, startPageFor } from './auth/startPage'
import { AppLayout } from './pages/AppLayout'
import { LoginPage } from './pages/LoginPage'
import { AdminStartPage, GardenerStartPage, KitchenStartPage, NoRolePage } from './pages/StartPages'

interface Props {
  /** Replaced in tests. */
  authApi?: AuthApi
}

export default function App({ authApi }: Props) {
  return (
    <AuthProvider api={authApi}>
      <Routes>
        <Route path={paths.login} element={<LoginPage />} />
        <Route element={<RequireLogin />}>
          <Route element={<AppLayout />}>
            <Route path={paths.gardener} element={<GardenerStartPage />} />
            <Route path={paths.kitchen} element={<KitchenStartPage />} />
            <Route path={paths.admin} element={<AdminStartPage />} />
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
