import { Settings } from 'lucide-react'
import { Link, NavLink, useLocation } from 'react-router'
import type { CurrentUser } from '../auth/authApi'
import { Icon } from '../ui/Icon'
import { ProfileMenu } from './ProfileMenu'
import { isSettingsPath, settingsHome } from './settings'
import type { Tab } from './tabs'

interface Props {
  user: CurrentUser
  /** The farm's name from Organisation. Empty until it has been read. */
  organisationName: string
  /** Empty on a phone, where the tabs are in the bottom navigation. */
  tabs: readonly Tab[]
  onLogOut(): void
}

/**
 * The top bar (TopBar in the design system): the farm's name, the screens of the user's roles, the
 * gear for administrators and the profile menu.
 */
export function TopBar({ user, organisationName, tabs, onLogOut }: Props) {
  const { pathname } = useLocation()
  const isAdmin = user.roles.includes('ADMIN')

  return (
    <header className="hv-topbar">
      <span className="hv-brand" data-slot="organisation">
        {organisationName}
      </span>
      {tabs.length > 0 && (
        <nav className="hv-tabs" aria-label="Skærme">
          {tabs.map((tab) => (
            <NavLink key={tab.path} to={tab.path} className="hv-tab">
              {tab.label}
            </NavLink>
          ))}
        </nav>
      )}
      <div className="hv-topbar-end">
        {isAdmin && (
          <Link
            to={settingsHome}
            className="hv-icon-btn hv-icon-btn-quiet"
            aria-label="Indstillinger"
            aria-current={isSettingsPath(pathname) ? 'page' : undefined}
          >
            <Icon icon={Settings} />
          </Link>
        )}
        <ProfileMenu user={user} onLogOut={onLogOut} />
      </div>
    </header>
  )
}
