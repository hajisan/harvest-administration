import type { ReactNode } from 'react'
import { SettingsMenu } from '../shell/SettingsMenu'

/**
 * The settings pages (docs/design/navigation.md): the settings menu on the left and the chosen page
 * on the right. Administrators only, behind the gear in the top bar.
 */
export function AdminLayout({ children }: { children: ReactNode }) {
  return (
    <div className="app-settings">
      <SettingsMenu />
      <main className="app-settings-content">{children}</main>
    </div>
  )
}
