import { useState, type FormEvent } from 'react'
import type { Role } from '../auth/authApi'
import { failureText } from './failureText'
import { RoleCheckboxes } from './RoleCheckboxes'
import type { User, UsersApi, UsersFailure } from './usersApi'

interface Props {
  api: UsersApi
  onCreated(user: User): void
  onCancel(): void
  onSessionEnded(): void
}

/** Creates a user with a temporary password, which the administrator gives to the user. */
export function NewUserForm({ api, onCreated, onCancel, onSessionEnded }: Props) {
  const [name, setName] = useState('')
  const [email, setEmail] = useState('')
  const [temporaryPassword, setTemporaryPassword] = useState('')
  const [roles, setRoles] = useState<Role[]>([])
  const [failure, setFailure] = useState<UsersFailure | 'no-role' | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (roles.length === 0) {
      setFailure('no-role')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await api.create({
      name: name.trim(),
      email: email.trim(),
      temporaryPassword,
      roles,
    })
    setSubmitting(false)
    if (result.ok) onCreated(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  return (
    <form onSubmit={handleSubmit} className="form panel" aria-label="Ny bruger">
      <h2>Ny bruger</h2>
      <label className="field">
        <span>Navn</span>
        <input
          name="name"
          autoComplete="off"
          required
          maxLength={200}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <label className="field">
        <span>E-mail</span>
        <input
          type="email"
          name="email"
          autoComplete="off"
          autoCapitalize="none"
          required
          maxLength={254}
          aria-invalid={failure === 'email-taken'}
          value={email}
          onChange={(event) => setEmail(event.target.value)}
        />
      </label>
      <div className="field">
        <label htmlFor="new-user-password">Midlertidig adgangskode</label>
        {/* Visible on purpose: the administrator has to pass it on to the user. */}
        <input
          id="new-user-password"
          name="temporaryPassword"
          autoComplete="off"
          autoCapitalize="none"
          autoCorrect="off"
          spellCheck={false}
          required
          minLength={8}
          maxLength={64}
          aria-describedby="new-user-password-hint"
          value={temporaryPassword}
          onChange={(event) => setTemporaryPassword(event.target.value)}
        />
        <small id="new-user-password-hint">Mindst 8 tegn. Giv den til brugeren personligt.</small>
      </div>
      <RoleCheckboxes selected={roles} onChange={setRoles} />
      {failure && (
        <p role="alert" className="alert">
          {failure === 'no-role' ? 'Vælg mindst én rolle.' : failureText[failure]}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Opretter …' : 'Opret bruger'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Annuller
        </button>
      </div>
    </form>
  )
}
