import type { Role } from './authApi'

export const paths = {
  login: '/login',
  gardener: '/gartner',
  kitchen: '/koekken',
  admin: '/admin',
  noRole: '/ingen-adgang',
} as const

/**
 * The page a user lands on after login. A user with several roles lands on the page of the role
 * they use most in daily work: gardeners weigh, kitchens order, administration comes last.
 */
export function startPageFor(roles: readonly Role[]): string {
  if (roles.includes('GARDENER')) return paths.gardener
  if (roles.includes('KITCHEN')) return paths.kitchen
  if (roles.includes('ADMIN')) return paths.admin
  return paths.noRole
}
