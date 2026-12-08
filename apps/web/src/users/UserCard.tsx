import { useState, type FormEvent } from 'react'
import type { Role } from '../auth/authApi'
import { roleLabels } from '../auth/roleLabels'
import { failureText } from './failureText'
import { RoleCheckboxes } from './RoleCheckboxes'
import type { User, UsersApi, UsersFailure, UsersResult } from './usersApi'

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

type Mode = 'view' | 'edit-roles' | 'confirm-deactivate' | 'reset-password'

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
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [failure, setFailure] = useState<UsersFailure | 'no-role' | null>(null)
  const [passwordReset, setPasswordReset] = useState(false)
  const [busy, setBusy] = useState(false)

  /** Sends a change and shows the result. Resolves to whether it succeeded. */
  async function run(request: () => Promise<UsersResult<User>>, ownRoles = false) {
    setBusy(true)
    setFailure(null)
    setPasswordReset(false)
    const result = await request()
    setBusy(false)
    if (!result.ok) {
      if (result.reason === 'session-ended') onSessionEnded()
      else setFailure(result.reason)
      return false
    }
    if (ownRoles) {
      onOwnRolesChanged()
      return true
    }
    setMode('view')
    onChanged(result.value)
    return true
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
    changeMode('edit-roles')
  }

  function startResettingPassword() {
    setTemporaryPassword('')
    changeMode('reset-password')
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (await run(() => api.resetPassword(user.id, temporaryPassword))) {
      setTemporaryPassword('')
      setPasswordReset(true)
    }
  }

  function changeMode(next: Mode) {
    setFailure(null)
    setPasswordReset(false)
    setMode(next)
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
          {user.active && user.mustChangePassword && (
            <span className="tag tag-temporary">Midlertidig adgangskode</span>
          )}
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
            <button type="button" className="button" onClick={() => changeMode('view')}>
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
            <button type="button" className="button" onClick={() => changeMode('view')}>
              Annuller
            </button>
          </div>
        </div>
      )}

      {mode === 'reset-password' && (
        <form
          className="form"
          aria-label={`Nulstil adgangskode for ${user.name}`}
          onSubmit={resetPassword}
        >
          <div className="field">
            <label htmlFor={`reset-password-${user.id}`}>Ny midlertidig adgangskode</label>
            {/* Visible on purpose: the administrator has to pass it on to the user. */}
            <input
              id={`reset-password-${user.id}`}
              name="temporaryPassword"
              autoComplete="off"
              autoCapitalize="none"
              autoCorrect="off"
              spellCheck={false}
              required
              minLength={8}
              maxLength={64}
              value={temporaryPassword}
              onChange={(event) => setTemporaryPassword(event.target.value)}
            />
            <small>8–64 tegn. Giv den til brugeren.</small>
          </div>
          <p className="notice">
            {user.name} bliver logget ud på alle enheder. Den gamle adgangskode holder op med at
            virke, og brugeren skal vælge en ny ved næste login.
          </p>
          <div className="actions">
            <button type="submit" className="button button-primary" disabled={busy}>
              Nulstil adgangskode
            </button>
            <button type="button" className="button" onClick={() => changeMode('view')}>
              Annuller
            </button>
          </div>
        </form>
      )}

      {mode === 'view' && (
        <div className="actions">
          {user.active && (
            <button type="button" className="button" onClick={startEditing}>
              Ret roller
            </button>
          )}
          {user.active && !isSelf && (
            <button type="button" className="button" onClick={startResettingPassword}>
              Nulstil adgangskode
            </button>
          )}
          {user.active && !isSelf && (
            <button
              type="button"
              className="button"
              onClick={() => changeMode('confirm-deactivate')}
            >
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

      {passwordReset && (
        <p role="status" className="notice">
          Adgangskoden er nulstillet. {user.name} er logget ud og skal vælge en ny ved næste login.
        </p>
      )}

      {failure && (
        <p role="alert" className="alert">
          {failure === 'no-role' ? 'Vælg mindst én rolle.' : failureText[failure]}
        </p>
      )}
    </li>
  )
}
