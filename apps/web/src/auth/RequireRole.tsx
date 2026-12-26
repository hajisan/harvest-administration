import { Navigate, Outlet } from 'react-router'
import { useAuth } from './AuthContext'
import { mayOpen, type ProtectedPath } from './pageAccess'
import { startPageFor } from './startPage'

interface Props {
  /** The page being guarded. Its rule is looked up in `pageAccess`. */
  page: ProtectedPath
}

/**
 * Shows the nested page only to users the page's rule allows. Others go to their own start page.
 * The API enforces the same rules, this only spares the user a page they cannot use.
 */
export function RequireRole({ page }: Props) {
  const { user } = useAuth()
  if (!user) return null
  if (!mayOpen(page, user.roles)) return <Navigate to={startPageFor(user.roles)} replace />
  return <Outlet />
}
