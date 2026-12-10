import type { ReactNode } from 'react'
import { NavLink } from 'react-router'
import { paths } from '../auth/startPage'

const adminSections = [
  { path: paths.admin, label: 'Brugere' },
  { path: paths.crops, label: 'Afgrøder' },
  { path: paths.cropGroups, label: 'Kategorier og plantefamilier' },
  { path: paths.customers, label: 'Kunder' },
  { path: paths.containers, label: 'Beholdere' },
  { path: paths.seasons, label: 'Sæsoner' },
  { path: paths.organisation, label: 'Organisation' },
]

/**
 * The administration pages with a menu between them. It grows into the settings page in
 * docs/design/navigation.md as more master data is added.
 */
export function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <main>
      <h1>Administration</h1>
      <nav className="sub-nav" aria-label="Administration">
        {adminSections.map((section) => (
          <NavLink key={section.path} to={section.path} end className="nav-link">
            {section.label}
          </NavLink>
        ))}
      </nav>
      {children}
    </main>
  )
}
