import { Building2, CalendarRange, Sprout, Store, Tags, Users } from 'lucide-react'
import type { ProtectedPath } from '../auth/pageAccess'
import { paths } from '../auth/startPage'
import type { Glyph } from '../ui/Icon'
import { CrateGlyph } from '../containers/ContainerIcon'

export interface SettingsItem {
  path: ProtectedPath
  label: string
  icon: Glyph
}

/**
 * The settings menu, as in the design system's SettingsMenu. Only pages that exist are listed: a
 * story adds its page (e.g. import) with one line in its group.
 */
export const settingsGroups: readonly { label: string; items: readonly SettingsItem[] }[] = [
  {
    label: 'Grunddata',
    items: [
      { path: paths.crops, label: 'Afgrøder', icon: Sprout },
      { path: paths.cropGroups, label: 'Kategorier og plantefamilier', icon: Tags },
      { path: paths.seasons, label: 'Sæsoner', icon: CalendarRange },
      { path: paths.customers, label: 'Kunder', icon: Store },
      { path: paths.containers, label: 'Beholdere', icon: CrateGlyph },
    ],
  },
  {
    label: 'Gården',
    items: [
      { path: paths.organisation, label: 'Organisation', icon: Building2 },
      { path: paths.admin, label: 'Brugere', icon: Users },
    ],
  },
]

/** Where the gear in the top bar leads: the first page in the menu. */
export const settingsHome: ProtectedPath = settingsGroups[0].items[0].path

/** Whether a path is one of the settings pages, so the gear can show that settings are open. */
export function isSettingsPath(pathname: string): boolean {
  return settingsGroups.some((group) => group.items.some((item) => item.path === pathname))
}
