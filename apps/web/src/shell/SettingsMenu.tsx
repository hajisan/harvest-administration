import { Fragment } from 'react'
import { NavLink } from 'react-router'
import { Icon } from '../ui/Icon'
import { settingsGroups } from './settings'

/** The menu on the left of the settings pages (SettingsMenu in the design system). Administrators only. */
export function SettingsMenu() {
  return (
    <nav className="hv-setmenu app-setmenu" aria-label="Indstillinger">
      <h1 className="title-2">Indstillinger</h1>
      {settingsGroups.map((group) => (
        <Fragment key={group.label}>
          <span className="hv-setmenu-group">{group.label}</span>
          {group.items.map((item) => (
            <NavLink key={item.path} to={item.path} end>
              <Icon icon={item.icon} />
              <span>{item.label}</span>
            </NavLink>
          ))}
        </Fragment>
      ))}
    </nav>
  )
}
