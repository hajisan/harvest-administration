import { useState } from 'react'
import { Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'

/** Header with the user's name and a logout button around every page behind login. */
export function AppLayout() {
  const { user, logOut } = useAuth()
  const [logoutFailed, setLogoutFailed] = useState(false)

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
      {logoutFailed && (
        <p role="alert" className="alert">
          Du blev ikke logget ud, fordi der ikke er forbindelse til serveren. Prøv igen.
        </p>
      )}
      <Outlet />
    </>
  )
}
