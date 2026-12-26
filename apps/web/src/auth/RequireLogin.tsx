import { Navigate, Outlet } from 'react-router'
import { useAuth } from './AuthContext'
import { paths } from './startPage'
import { Loading } from '../ui/Loading'

/** Shows the nested pages only to a logged-in user. Everyone else is sent to the login page. */
export function RequireLogin() {
  const { user } = useAuth()
  if (user === undefined) return <Loading text="Tjekker, om du er logget ind …" rows={0} />
  if (user === null) return <Navigate to={paths.login} replace />
  return <Outlet />
}
