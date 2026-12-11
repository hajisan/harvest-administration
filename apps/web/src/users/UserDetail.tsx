import { Info } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import type { Role } from '../auth/authApi'
import type { Customer } from '../customers/customersApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { SelectButton } from '../ui/SelectButton'
import { failureText } from './failureText'
import { RoleCheckboxes } from './RoleCheckboxes'
import { rolesText, userBadges } from './userText'
import type { User, UsersApi, UsersFailure, UsersResult } from './usersApi'

interface Props {
  user: User
  /** The logged-in administrator's own user. */
  isSelf: boolean
  api: UsersApi
  /** Every customer, archived ones too, so a link to an archived customer still has a name. Null while loading or if loading failed. */
  customers: Customer[] | null
  onChanged(user: User, message: string): void
  onSessionEnded(): void
  /** The API ends the sessions of a user whose roles change, also one's own. */
  onOwnRolesChanged(): void
}

type Section = 'roles' | 'kitchen' | 'password' | 'active'

/** A failure and the part of the panel it belongs to, so it is shown where the user acted. */
interface Failure {
  section: Section
  reason: UsersFailure | 'no-role'
}

/**
 * The chosen user in the detail panel: roles, the kitchen's customer, a new temporary password and
 * deactivation, each with its own button.
 */
export function UserDetail({
  user,
  isSelf,
  api,
  customers,
  onChanged,
  onSessionEnded,
  onOwnRolesChanged,
}: Props) {
  const [roles, setRoles] = useState<Role[]>(user.roles)
  const [customerId, setCustomerId] = useState(user.customerId ?? '')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [confirmingDeactivate, setConfirmingDeactivate] = useState(false)
  const [failure, setFailure] = useState<Failure | null>(null)
  const [busy, setBusy] = useState(false)
  const isKitchen = user.roles.includes('KITCHEN')
  // Saving the same roles would still end the user's sessions, so the button waits for a change.
  // It uses aria-disabled, as the design system's disabled buttons do, so it can still be focused.
  const rolesChanged =
    roles.length !== user.roles.length || roles.some((role) => !user.roles.includes(role))

  /** Sends a change and shows the result. Resolves to whether it succeeded. */
  async function run(
    section: Section,
    request: () => Promise<UsersResult<User>>,
    message: string,
    ownRoles = false,
  ) {
    setBusy(true)
    setFailure(null)
    const result = await request()
    setBusy(false)
    if (!result.ok) {
      if (result.reason === 'session-ended') onSessionEnded()
      else setFailure({ section, reason: result.reason })
      return false
    }
    if (ownRoles) {
      onOwnRolesChanged()
      return true
    }
    onChanged(result.value, message)
    return true
  }

  function saveRoles() {
    // The button stays focusable while nothing has changed (aria-disabled), so the press is ignored here.
    if (!rolesChanged) return
    if (roles.length === 0) {
      setFailure({ section: 'roles', reason: 'no-role' })
      return
    }
    run('roles', () => api.changeRoles(user.id, roles), `Rollerne for ${user.name} er gemt`, isSelf)
  }

  async function resetPassword(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const done = await run(
      'password',
      () => api.resetPassword(user.id, temporaryPassword),
      `Adgangskoden for ${user.name} er nulstillet, brugeren er logget ud`,
    )
    if (done) setTemporaryPassword('')
  }

  function failureIn(section: Section) {
    if (failure?.section !== section || failure.reason === 'no-role') return null
    return (
      <FailureBanner offline={failure.reason === 'unavailable'}>
        {failureText[failure.reason]}
      </FailureBanner>
    )
  }

  const badges = userBadges(user)

  return (
    <section className="app-detail" aria-labelledby={`user-${user.id}`}>
      <div className="app-detail-head">
        <h3 id={`user-${user.id}`} className="title-2">
          {user.name}
          {isSelf && ' (dig)'}
        </h3>
        <span className="app-muted">{user.email}</span>
        <span className="app-muted">{rolesText(user, customers)}</span>
        {badges.length > 0 && <span className="app-badges">{badges}</span>}
      </div>

      {user.active && (
        <div className="app-form">
          <RoleCheckboxes
            selected={roles}
            onChange={setRoles}
            locked={isSelf ? ['ADMIN'] : []}
            error={
              failure?.section === 'roles' && failure.reason === 'no-role'
                ? 'Vælg mindst én rolle.'
                : null
            }
          />
          {isSelf && (
            <Banner tone="info" icon={Info}>
              Du bliver logget ud, når dine egne roller ændres.
            </Banner>
          )}
          {failureIn('roles')}
          <span className="app-actions">
            <Button disabled={busy} aria-disabled={!rolesChanged} onClick={saveRoles}>
              Gem roller
            </Button>
          </span>
        </div>
      )}

      {user.active && isKitchen && customers && (
        <form
          className="app-form"
          aria-label={`Vælg køkken for ${user.name}`}
          onSubmit={(event) => {
            event.preventDefault()
            run(
              'kitchen',
              () => api.linkToCustomer(user.id, customerId || null),
              `Køkkenet for ${user.name} er gemt`,
            )
          }}
        >
          <SelectButton
            label="Køkken for kunden"
            name="customerId"
            value={customerId}
            options={[
              { value: '', label: 'Ikke knyttet til et køkken' },
              ...customers
                .filter((customer) => !customer.archived || customer.id === user.customerId)
                .map((customer) => ({
                  value: customer.id,
                  label: customer.archived ? `${customer.name} (arkiveret)` : customer.name,
                  disabled: customer.archived,
                })),
            ]}
            hint={
              customers.length === 0
                ? 'Der er ingen kunder endnu. Opret dem under Kunder.'
                : undefined
            }
            onChange={setCustomerId}
          />
          {failureIn('kitchen')}
          <span className="app-actions">
            <Button type="submit" disabled={busy}>
              Gem køkken
            </Button>
          </span>
        </form>
      )}

      {user.active && !isSelf && (
        <form
          className="app-form"
          aria-label={`Nulstil adgangskode for ${user.name}`}
          onSubmit={resetPassword}
        >
          {/* Visible on purpose: the administrator has to pass it on to the user. */}
          <Field
            label="Ny midlertidig adgangskode"
            hint={`8–64 tegn. ${user.name} bliver logget ud på alle enheder, og den gamle adgangskode holder op med at virke.`}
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
          {failureIn('password')}
          <span className="app-actions">
            <Button type="submit" disabled={busy}>
              Nulstil adgangskode
            </Button>
          </span>
        </form>
      )}

      <div className="app-detail-end">
        {failureIn('active')}
        {user.active && !isSelf && !confirmingDeactivate && (
          <Button onClick={() => setConfirmingDeactivate(true)}>Deaktiver</Button>
        )}
        {user.active && !isSelf && confirmingDeactivate && (
          <div className="app-confirm" role="group" aria-label={`Deaktiver ${user.name}`}>
            <p>{user.name} bliver logget ud og kan ikke logge ind igen, men historikken bevares.</p>
            <span className="app-actions">
              <Button
                disabled={busy}
                onClick={() =>
                  run(
                    'active',
                    () => api.changeActive(user.id, false),
                    `${user.name} er deaktiveret`,
                  )
                }
              >
                Deaktiver brugeren
              </Button>
              <Button onClick={() => setConfirmingDeactivate(false)}>Behold brugeren</Button>
            </span>
          </div>
        )}
        {!user.active && (
          <Button
            disabled={busy}
            onClick={() =>
              run('active', () => api.changeActive(user.id, true), `${user.name} er genaktiveret`)
            }
          >
            Genaktiver
          </Button>
        )}
      </div>
    </section>
  )
}
