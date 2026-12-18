import type { CurrentUser, Role } from './authApi'

export const paths = {
  login: '/login',
  changePassword: '/skift-adgangskode',
  gardener: '/gartner',
  harvestPlan: '/hoestliste',
  weighing: '/vejning',
  kitchen: '/koekken',
  prices: '/priser',
  newPricePeriod: '/priser/ny-periode',
  overview: '/overblik',
  monthlyStatement: '/overblik/maanedsopgoerelse',
  harvestRecord: '/overblik/hoestopgoerelse',
  admin: '/admin',
  containers: '/admin/beholdere',
  customers: '/admin/kunder',
  crops: '/admin/afgroeder',
  cropGroups: '/admin/kategorier',
  seasons: '/admin/saesoner',
  organisation: '/admin/organisation',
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

/**
 * Where a logged-in user belongs: choosing a new password if they logged in with a temporary one
 * (US-AU-03), otherwise their start page.
 */
export function landingPageFor(user: CurrentUser): string {
  return user.mustChangePassword ? paths.changePassword : startPageFor(user.roles)
}
