import type { Role } from '../auth/authApi'
import { allRoles, roleLabels } from '../auth/roleLabels'

interface Props {
  selected: readonly Role[]
  onChange(roles: Role[]): void
  /** Roles that are shown as chosen but cannot be removed. */
  locked?: readonly Role[]
}

/** One large checkbox per role. A user can have several roles, and their permissions add up. */
export function RoleCheckboxes({ selected, onChange, locked = [] }: Props) {
  function toggle(role: Role, checked: boolean) {
    const next = checked ? [...selected, role] : selected.filter((r) => r !== role)
    onChange(allRoles.filter((r) => next.includes(r)))
  }

  return (
    <fieldset className="choices">
      <legend>Roller</legend>
      {allRoles.map((role) => (
        <label key={role} className="choice">
          <input
            type="checkbox"
            name="roles"
            value={role}
            checked={selected.includes(role)}
            disabled={locked.includes(role)}
            onChange={(event) => toggle(role, event.target.checked)}
          />
          <span>{roleLabels[role]}</span>
        </label>
      ))}
    </fieldset>
  )
}
