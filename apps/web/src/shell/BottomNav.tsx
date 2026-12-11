import { NavLink } from 'react-router'
import { Icon } from '../ui/Icon'
import type { Tab } from './tabs'

/** The phone's navigation at the bottom (BottomNav in the design system): icon over a short word. */
export function BottomNav({ tabs }: { tabs: readonly Tab[] }) {
  return (
    <nav className="hv-bottomnav app-bottomnav" aria-label="Skærme">
      {tabs.map((tab) => (
        <NavLink key={tab.path} to={tab.path}>
          <Icon icon={tab.icon} />
          {tab.label}
        </NavLink>
      ))}
    </nav>
  )
}
