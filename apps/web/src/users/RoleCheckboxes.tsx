import { useId } from 'react'
import type { Role } from '../auth/authApi'
import { allRoles, roleLabels } from '../auth/roleLabels'
import { Checkbox } from '../ui/Checkbox'
import { FieldError } from '../ui/Field'

interface Props {
  selected: readonly Role[]
  onChange(roles: Role[]): void
  /** Roles that are shown as chosen but cannot be removed. */
  locked?: readonly Role[]
  error?: string | null
}

/** One large checkbox per role. A user can have several roles, and their permissions add up. */
export function RoleCheckboxes({ selected, onChange, locked = [], error }: Props) {
  const labelId = useId()

  function toggle(role: Role, checked: boolean) {
    const next = checked ? [...selected, role] : selected.filter((r) => r !== role)
    onChange(allRoles.filter((r) => next.includes(r)))
  }

  return (
    <div className="app-choices" role="group" aria-labelledby={labelId}>
      <span className="app-group-label" id={labelId}>
        Roller
      </span>
      {allRoles.map((role) => (
        <Checkbox
          key={role}
          checked={selected.includes(role)}
          disabled={locked.includes(role)}
          onChange={(checked) => toggle(role, checked)}
        >
          {roleLabels[role]}
        </Checkbox>
      ))}
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
