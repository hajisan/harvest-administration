import type { Role } from './authApi'

/** Roles in the order they are shown, with their Danish names. */
export const roleLabels: Record<Role, string> = {
  GARDENER: 'Gartner',
  KITCHEN: 'Køkken',
  ADMIN: 'Administrator',
}

export const allRoles = Object.keys(roleLabels) as Role[]
