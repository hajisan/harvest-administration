import { useState, type ReactNode } from 'react'
import { Navigate, Outlet, useLocation } from 'react-router'
import { useAuth } from './AuthContext'
import { paths, startPageFor } from './startPage'

interface Props {
  /** Where a user with a temporary password chooses their own. */
  choosePage: ReactNode
}

/**
 * Shows the nested pages only to a user who has chosen their own password. A user who logged in
 * with a temporary password chooses one first (US-AU-03), and is then sent to their start page: the
 * address they are on is also the page for changing a password one has chosen (US-AU-05). The API
 * refuses their requests anyway, this only spares them pages that would fail.
 */
export function RequireOwnPassword({ choosePage }: Props) {
  const { user } = useAuth()
  const { pathname } = useLocation()
  const onPasswordPage = pathname === paths.changePassword
  const [choosing, setChoosing] = useState(false)

  if (!user) return null
  if (user.mustChangePassword) {
    if (!choosing) setChoosing(true)
    return onPasswordPage ? choosePage : <Navigate to={paths.changePassword} replace />
  }
  if (choosing) {
    if (onPasswordPage) return <Navigate to={startPageFor(user.roles)} replace />
    setChoosing(false)
  }
  return <Outlet />
}
