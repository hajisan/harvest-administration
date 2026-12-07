import { useState } from 'react'
import { NavLink, Outlet } from 'react-router'
import type { Role } from '../auth/authApi'
import { useAuth } from '../auth/AuthContext'
import { paths } from '../auth/startPage'

/** The pages a role works in, in the order they are shown. */
const sections: { role: Role; path: string; label: string }[] = [
  { role: 'GARDENER', path: paths.gardener, label: 'Dagens høst' },
  { role: 'KITCHEN', path: paths.kitchen, label: 'Bestillinger' },
  { role: 'ADMIN', path: paths.admin, label: 'Administration' },
]

/**
 * Header with the user's name and a logout button around every page behind login. Users with
 * more than one role (e.g. gardener and administrator) get links between their pages.
 */
export function AppLayout() {
  const { user, logOut } = useAuth()
  const [logoutFailed, setLogoutFailed] = useState(false)
  const mySections = sections.filter((section) => user?.roles.includes(section.role))

  async function handleLogout() {
    setLogoutFailed(false)
    try {
      await logOut()
    } catch {
      // The session may still be alive on the server, so the user must not think they are out.
      setLogoutFailed(true)
    }
  }

  return (
    <>
      <header className="app-header">
        <span className="app-name">Høstadministration</span>
        <span className="user-name">{user?.name}</span>
        <button type="button" className="button" onClick={handleLogout}>
          Log ud
        </button>
      </header>
      {mySections.length > 1 && (
        <nav className="app-nav" aria-label="Sider">
          {mySections.map((section) => (
            <NavLink key={section.path} to={section.path} className="nav-link">
              {section.label}
            </NavLink>
          ))}
        </nav>
      )}
      {logoutFailed && (
        <p role="alert" className="alert">
          Du blev ikke logget ud, fordi der ikke er forbindelse til serveren. Prøv igen.
        </p>
      )}
      <Outlet />
    </>
  )
}
