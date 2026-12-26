import { KeyRound, LockKeyhole, TriangleAlert } from 'lucide-react'
import type { ReactNode } from 'react'
import { allRoles, roleLabels } from '../auth/roleLabels'
import type { Customer } from '../customers/customersApi'
import { StatusBadge } from '../ui/StatusBadge'
import type { User } from './usersApi'

/**
 * The marks a user can have, the most important first: deactivated, a kitchen user who cannot
 * order because no customer is chosen, and a temporary password not yet replaced.
 */
export function userBadges(user: User): ReactNode[] {
  const badges: ReactNode[] = []
  if (!user.active) {
    badges.push(
      <StatusBadge key="inactive" tone="neutral" icon={LockKeyhole}>
        Deaktiveret
      </StatusBadge>,
    )
    return badges
  }
  if (user.roles.includes('KITCHEN') && !user.customerId) {
    badges.push(
      <StatusBadge key="kitchen" tone="warn" icon={TriangleAlert}>
        Ikke knyttet til et køkken
      </StatusBadge>,
    )
  }
  if (user.mustChangePassword) {
    badges.push(
      <StatusBadge key="password" tone="neutral" icon={KeyRound}>
        Midlertidig adgangskode
      </StatusBadge>,
    )
  }
  return badges
}

/**
 * "Gartner, administrator" or "Køkken for Restaurant A": the user's roles, with the customer a
 * kitchen user orders for.
 */
export function rolesText(user: User, customers: Customer[] | null): string {
  const customer = customers?.find((c) => c.id === user.customerId)
  const parts = allRoles
    .filter((role) => user.roles.includes(role))
    .map((role) => {
      const label = roleLabels[role]
      if (role !== 'KITCHEN' || !user.customerId) return label
      const name = customer ? customer.name : 'en kunde'
      return `${label} for ${name}${customer?.archived ? ' (arkiveret)' : ''}`
    })
  if (parts.length === 0) return 'Ingen roller'
  return parts.map((part, index) => (index === 0 ? part : lowerFirst(part))).join(', ')
}

function lowerFirst(text: string) {
  return text.charAt(0).toLowerCase() + text.slice(1)
}
