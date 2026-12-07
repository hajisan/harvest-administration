import { Navigate, Outlet } from 'react-router'
import { useAuth } from './AuthContext'
import { paths } from './startPage'

/** Shows the nested pages only to a logged-in user. Everyone else is sent to the login page. */
export function RequireLogin() {
  const { user } = useAuth()
  if (user === undefined) return <p className="loading">Indlæser …</p>
  if (user === null) return <Navigate to={paths.login} replace />
  return <Outlet />
}
