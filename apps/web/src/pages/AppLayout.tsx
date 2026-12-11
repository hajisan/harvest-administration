import { WifiOff } from 'lucide-react'
import { useEffect, useState } from 'react'
import { Outlet } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { BottomNav } from '../shell/BottomNav'
import { phoneTabsFor, tabsFor } from '../shell/tabs'
import { TopBar } from '../shell/TopBar'
import { useIsPhone } from '../shell/useIsPhone'
import { Banner } from '../ui/Banner'
import { ToastProvider } from '../ui/Toast'

interface Props {
  /** Replaced in tests. */
  organisationApi?: OrganisationApi
}

/**
 * The app shell around every page behind login (docs/design/navigation.md): the top bar with the
 * farm's name, the tabs of the user's roles on an iPad, the bottom navigation on a phone, and the
 * toast the pages confirm their changes in.
 */
export function AppLayout({ organisationApi = defaultOrganisationApi }: Props) {
  const { user, logOut } = useAuth()
  const isPhone = useIsPhone()
  const [organisationName, setOrganisationName] = useState('')
  const [logoutFailed, setLogoutFailed] = useState(false)

  useEffect(() => {
    let current = true
    organisationApi.own().then((result) => {
      // The name only labels the top bar. Without it every page still works, so a failed read
      // leaves the space empty instead of covering the page with an error.
      if (current && result.ok) setOrganisationName(result.value.name)
    })
    return () => {
      current = false
    }
  }, [organisationApi])

  if (!user) return null

  async function handleLogout() {
    setLogoutFailed(false)
    try {
      await logOut()
    } catch {
      // The session may still be alive on the server, so the user must not think they are out.
      setLogoutFailed(true)
    }
  }

  const phoneTabs = phoneTabsFor(user.roles)
  return (
    <div
      className={
        isPhone && phoneTabs.length > 0 ? 'app-shell app-shell-with-bottomnav' : 'app-shell'
      }
    >
      <TopBar
        user={user}
        organisationName={organisationName}
        tabs={isPhone ? [] : tabsFor(user.roles)}
        onLogOut={handleLogout}
      />
      {logoutFailed && (
        <div className="app-shell-banner">
          <Banner tone="danger" icon={WifiOff}>
            Du blev ikke logget ud, fordi der ikke er forbindelse til serveren. Prøv igen.
          </Banner>
        </div>
      )}
      <ToastProvider>
        <Outlet />
      </ToastProvider>
      {isPhone && phoneTabs.length > 0 && <BottomNav tabs={phoneTabs} />}
    </div>
  )
}
