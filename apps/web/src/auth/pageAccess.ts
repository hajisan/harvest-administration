import type { Role } from './authApi'
import { paths } from './startPage'

/** Every page behind login. The login page is the only one open to everybody. */
export type ProtectedPath = Exclude<(typeof paths)[keyof typeof paths], typeof paths.login>

/** The role that may open a page, or `everyone` for every logged-in user. */
export type PageAccess = Role | 'everyone'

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
  [paths.noRole]: 'everyone',
}

/** Whether a user with these roles may open the page. */
export function mayOpen(path: ProtectedPath, roles: readonly Role[]): boolean {
  const access = pageAccess[path]
  return access === 'everyone' || roles.includes(access)
}
