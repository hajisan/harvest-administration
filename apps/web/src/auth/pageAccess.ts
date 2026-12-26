import type { Role } from './authApi'
import { paths } from './startPage'

/** Every page behind login. The login page is the only one open to everybody. */
export type ProtectedPath = Exclude<(typeof paths)[keyof typeof paths], typeof paths.login>

/**
 * The role that may open a page, the roles of which any one may open it, `everyone` for every
 * logged-in user, or `no-role` for users who have no role yet.
 */
export type PageAccess = Role | readonly Role[] | 'everyone' | 'no-role'

/**
 * Who may open each page behind login (US-AU-04). A path added to `paths` does not compile until
 * it is given a rule here. The API enforces the same rules on the data; this only keeps users away
 * from pages they cannot use.
 */
export const pageAccess: Record<ProtectedPath, PageAccess> = {
  [paths.changePassword]: 'everyone',
  [paths.gardener]: 'GARDENER',
  // Only gardeners create harvest plans. Kitchens see the plan on the order page (US-BE-01).
  [paths.harvestPlan]: 'GARDENER',
  // Only gardeners weigh, and kitchens never see weighings (US-VE-01, docs/design/navigation.md).
  [paths.weighing]: 'GARDENER',
  [paths.kitchen]: 'KITCHEN',
  // Gardeners read the price list, only administrators change it (US-PR-01 AC6).
  [paths.prices]: ['GARDENER', 'ADMIN'],
  // Only administrators set prices, also a whole new period at once (US-PR-06).
  [paths.newPricePeriod]: 'ADMIN',
  // The overview and the monthly statement are for administrators only (docs/design/navigation.md).
  [paths.overview]: 'ADMIN',
  [paths.monthlyStatement]: 'ADMIN',
  // The harvest record for the organic inspection is for administrators only (US-OV-05 AC4).
  [paths.harvestRecord]: 'ADMIN',
  [paths.admin]: 'ADMIN',
  [paths.containers]: 'ADMIN',
  [paths.customers]: 'ADMIN',
  [paths.crops]: 'ADMIN',
  [paths.cropGroups]: 'ADMIN',
  [paths.seasons]: 'ADMIN',
  [paths.organisation]: 'ADMIN',
  // The page tells the user they have no role, which is wrong for anyone who has one.
  [paths.noRole]: 'no-role',
}

/** Whether a user with these roles may open the page. */
export function mayOpen(path: ProtectedPath, roles: readonly Role[]): boolean {
  const access = pageAccess[path]
  if (access === 'everyone') return true
  if (access === 'no-role') return roles.length === 0
  if (typeof access === 'string') return roles.includes(access)
  return access.some((role) => roles.includes(role))
}
