import type { Role } from './authApi'
import { paths } from './startPage'

/** Every page behind login. The login page is the only one open to everybody. */
export type ProtectedPath = Exclude<(typeof paths)[keyof typeof paths], typeof paths.login>

/**
 * The role that may open a page, `everyone` for every logged-in user, or `no-role` for users who
 * have no role yet.
 */
export type PageAccess = Role | 'everyone' | 'no-role'

/**
 * Who may open each page behind login (US-AU-04). A path added to `paths` does not compile until
 * it is given a rule here. The API enforces the same rules on the data; this only keeps users away
 * from pages they cannot use.
 */
export const pageAccess: Record<ProtectedPath, PageAccess> = {
  [paths.changePassword]: 'everyone',
  [paths.gardener]: 'GARDENER',
  [paths.kitchen]: 'KITCHEN',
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
  return roles.includes(access)
}
