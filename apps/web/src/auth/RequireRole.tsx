import { Navigate, Outlet } from 'react-router'
import type { Role } from './authApi'
import { useAuth } from './AuthContext'
import { startPageFor } from './startPage'

interface Props {
  role: Role
}

/**
 * Shows the nested pages only to users with the role. Others go to their own start page. The API
 * enforces the same rule, this only spares the user a page they cannot use.
 */
export function RequireRole({ role }: Props) {
  const { user } = useAuth()
  if (!user) return null
  if (!user.roles.includes(role)) return <Navigate to={startPageFor(user.roles)} replace />
  return <Outlet />
}
