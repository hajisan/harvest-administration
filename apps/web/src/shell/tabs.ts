import { ChartColumn, ClipboardList, Scale, ShoppingBasket, Sprout, Tag } from 'lucide-react'
import type { Role } from '../auth/authApi'
import { mayOpen, type ProtectedPath } from '../auth/pageAccess'
import { paths } from '../auth/startPage'
import type { Glyph } from '../ui/Icon'

export interface Tab {
  path: ProtectedPath
  label: string
  icon: Glyph
}

/**
 * The screens in the top bar and the bottom navigation, in the order they are shown. A story adds
 * its screen with one line here. Who sees a tab follows its rule in `pageAccess`.
 */
export const tabs: readonly Tab[] = [
  { path: paths.kitchen, label: 'Bestilling', icon: ShoppingBasket },
  { path: paths.harvestPlan, label: 'Høstliste', icon: Sprout },
  { path: paths.gardener, label: 'Dagens høst', icon: ClipboardList },
  { path: paths.weighing, label: 'Vejning', icon: Scale },
  { path: paths.prices, label: 'Priser', icon: Tag },
  { path: paths.overview, label: 'Overblik', icon: ChartColumn },
]

/** The tabs in the top bar on an iPad: every role's tabs add up. */
export function tabsFor(roles: readonly Role[]): Tab[] {
  return tabs.filter((tab) => mayOpen(tab.path, roles))
}

/** The roles in the order that decides which one a phone shows. */
const phoneRoleOrder: readonly Role[] = ['GARDENER', 'KITCHEN', 'ADMIN']

/**
 * The tabs in the bottom navigation on a phone: one role's tabs only, the gardener's if the user is
 * one, then the kitchen's, then the administrator's (docs/design/navigation.md).
 */
export function phoneTabsFor(roles: readonly Role[]): Tab[] {
  const role = phoneRoleOrder.find((candidate) => roles.includes(candidate))
  return role ? tabsFor([role]) : []
}
