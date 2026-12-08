import { Navigate, Outlet } from 'react-router'
import { useAuth } from './AuthContext'
import { paths } from './startPage'

/**
 * Shows the nested pages only to a user who has chosen their own password. A user who logged in
 * with a temporary password is sent to choose one first (US-AU-03). The API refuses their
 * requests anyway, this only spares them pages that would fail.
 */
export function RequireOwnPassword() {
  const { user } = useAuth()
  if (!user) return null
  if (user.mustChangePassword) return <Navigate to={paths.changePassword} replace />
  return <Outlet />
}
