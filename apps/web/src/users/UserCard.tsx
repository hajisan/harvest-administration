import { useState, type FormEvent } from 'react'
import type { Role } from '../auth/authApi'
import type { Customer } from '../customers/customersApi'
import { roleLabels } from '../auth/roleLabels'
import { failureText } from './failureText'
import { RoleCheckboxes } from './RoleCheckboxes'
import type { User, UsersApi, UsersFailure, UsersResult } from './usersApi'

interface Props {
  user: User
  /** The logged-in administrator's own user. */
  isSelf: boolean
  api: UsersApi
  /** Every customer, archived ones too, so a link to an archived customer still has a name. Null while loading or if loading failed. */
  customers: Customer[] | null
  onChanged(user: User): void
  onSessionEnded(): void
  /** The API ends the sessions of a user whose roles change, also one's own. */
  onOwnRolesChanged(): void
}

type Mode = 'view' | 'edit-roles' | 'confirm-deactivate' | 'reset-password' | 'link-customer'

/** One user with their roles and status, and the actions an administrator can take. */
export function UserCard({
  user,
  isSelf,
  api,
  customers,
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
  const [customerId, setCustomerId] = useState('')
  const isKitchen = user.roles.includes('KITCHEN')
  const linkedCustomer = customers?.find((customer) => customer.id === user.customerId)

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

  function startLinkingCustomer() {
    setCustomerId(user.customerId ?? '')
    changeMode('link-customer')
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
        {isKitchen && <KitchenLink customerId={user.customerId} linkedCustomer={linkedCustomer} />}
      </div>

      {mode === 'link-customer' && (
        <form
          className="form"
          aria-label={`Vælg køkken for ${user.name}`}
          onSubmit={(event) => {
            event.preventDefault()
            run(() => api.linkToCustomer(user.id, customerId || null))
          }}
        >
          <label className="field">
            <span>Køkken for kunden</span>
            <select
              name="customerId"
              value={customerId}
              onChange={(event) => setCustomerId(event.target.value)}
            >
              <option value="">Ikke knyttet til et køkken</option>
              {customers
                ?.filter((customer) => !customer.archived || customer.id === user.customerId)
                .map((customer) => (
                  <option key={customer.id} value={customer.id} disabled={customer.archived}>
                    {customer.archived ? `${customer.name} (arkiveret)` : customer.name}
                  </option>
                ))}
            </select>
          </label>
          {customers?.length === 0 && (
            <p className="notice">Der er ingen kunder endnu. Opret dem under Kunder.</p>
          )}
          <div className="actions">
            <button type="submit" className="button button-primary" disabled={busy}>
              Gem køkken
            </button>
            <button type="button" className="button" onClick={() => changeMode('view')}>
              Annuller
            </button>
          </div>
        </form>
      )}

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
          {user.active && isKitchen && customers && (
            <button type="button" className="button" onClick={startLinkingCustomer}>
              Vælg køkken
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

interface KitchenLinkProps {
  customerId?: string
  linkedCustomer?: Customer
}

/**
 * Which customer a kitchen user orders for. A kitchen user without one cannot order (US-BE-01), so
 * that is shown as a warning the administrator sees in the list.
 */
function KitchenLink({ customerId, linkedCustomer }: KitchenLinkProps) {
  if (!customerId) {
    return <span className="kitchen-link kitchen-link-missing">Ikke knyttet til et køkken</span>
  }
  return (
    <span className="kitchen-link">
      Køkken for {linkedCustomer ? linkedCustomer.name : 'en kunde'}
      {linkedCustomer?.archived && ' (arkiveret)'}
    </span>
  )
}
