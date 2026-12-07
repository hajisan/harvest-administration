import { useState } from 'react'
import type { Role } from '../auth/authApi'
import { roleLabels } from '../auth/roleLabels'
import { failureText } from './failureText'
import { RoleCheckboxes } from './RoleCheckboxes'
import type { User, UsersApi, UsersFailure } from './usersApi'

interface Props {
  user: User
  /** The logged-in administrator's own user. */
  isSelf: boolean
  api: UsersApi
  onChanged(user: User): void
  onSessionEnded(): void
  /** The API ends the sessions of a user whose roles change, also one's own. */
  onOwnRolesChanged(): void
}

type Mode = 'view' | 'edit-roles' | 'confirm-deactivate'

/** One user with their roles and status, and the actions an administrator can take. */
export function UserCard({
  user,
  isSelf,
  api,
  onChanged,
  onSessionEnded,
  onOwnRolesChanged,
}: Props) {
  const [mode, setMode] = useState<Mode>('view')
  const [roles, setRoles] = useState<Role[]>(user.roles)
  const [failure, setFailure] = useState<UsersFailure | 'no-role' | null>(null)
  const [busy, setBusy] = useState(false)

  async function run(request: () => ReturnType<UsersApi['changeActive']>, ownRoles = false) {
    setBusy(true)
    setFailure(null)
    const result = await request()
    setBusy(false)
    if (!result.ok) {
      if (result.reason === 'session-ended') onSessionEnded()
      else setFailure(result.reason)
      return
    }
    if (ownRoles) {
      onOwnRolesChanged()
      return
    }
    setMode('view')
    onChanged(result.value)
  }

  function saveRoles() {
    if (roles.length === 0) {
      setFailure('no-role')
      return
    }
    const changed = roles.length !== user.roles.length || roles.some((r) => !user.roles.includes(r))
    if (!changed) {
      setMode('view')
      return
    }
    run(() => api.changeRoles(user.id, roles), isSelf)
  }

  function startEditing() {
    setRoles(user.roles)
    setFailure(null)
    setMode('edit-roles')
  }

  return (
    <li
      aria-label={user.name}
      className={user.active ? 'user-card' : 'user-card user-card-inactive'}
    >
      <div className="user-summary">
        <strong>
          {user.name}
          {isSelf && ' (dig)'}
        </strong>
        <span className="user-email">{user.email}</span>
        <span className="tags">
          {user.roles.map((role) => (
            <span key={role} className="tag">
              {roleLabels[role]}
            </span>
          ))}
          {!user.active && <span className="tag tag-inactive">Deaktiveret</span>}
        </span>
      </div>

      {mode === 'edit-roles' && (
        <div className="form">
          <RoleCheckboxes selected={roles} onChange={setRoles} locked={isSelf ? ['ADMIN'] : []} />
          {isSelf && <p className="notice">Du bliver logget ud, når dine egne roller ændres.</p>}
          <div className="actions">
            <button
              type="button"
              className="button button-primary"
              disabled={busy}
              onClick={saveRoles}
            >
              Gem roller
            </button>
            <button type="button" className="button" onClick={() => setMode('view')}>
              Annuller
            </button>
          </div>
        </div>
      )}

      {mode === 'confirm-deactivate' && (
        <div className="form">
          <p className="notice">
            Deaktiver {user.name}? Brugeren bliver logget ud og kan ikke logge ind igen, men
            historikken bevares.
          </p>
          <div className="actions">
            <button
              type="button"
              className="button button-danger"
              disabled={busy}
              onClick={() => run(() => api.changeActive(user.id, false))}
            >
              Ja, deaktiver
            </button>
            <button type="button" className="button" onClick={() => setMode('view')}>
              Annuller
            </button>
          </div>
        </div>
      )}

      {mode === 'view' && (
        <div className="actions">
          {user.active && (
            <button type="button" className="button" onClick={startEditing}>
              Ret roller
            </button>
          )}
          {user.active && !isSelf && (
            <button type="button" className="button" onClick={() => setMode('confirm-deactivate')}>
              Deaktiver
            </button>
          )}
          {!user.active && (
            <button
              type="button"
              className="button"
              disabled={busy}
              onClick={() => run(() => api.changeActive(user.id, true))}
            >
              Genaktiver
            </button>
          )}
        </div>
      )}

      {failure && (
        <p role="alert" className="alert">
          {failure === 'no-role' ? 'Vælg mindst én rolle.' : failureText[failure]}
        </p>
      )}
    </li>
  )
}
