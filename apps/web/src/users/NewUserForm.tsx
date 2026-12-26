import { useState, type FormEvent } from 'react'
import type { Role } from '../auth/authApi'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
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
    <form onSubmit={handleSubmit} className="app-form" aria-label="Ny bruger">
      <h3 className="title-2">Ny bruger</h3>
      <Field
        label="Navn"
        name="name"
        autoComplete="off"
        required
        maxLength={200}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <Field
        label="E-mail"
        type="email"
        name="email"
        autoComplete="off"
        autoCapitalize="none"
        required
        maxLength={254}
        error={failure === 'email-taken' ? failureText['email-taken'] : null}
        value={email}
        onChange={(event) => setEmail(event.target.value)}
      />
      {/* Visible on purpose: the administrator has to pass it on to the user. */}
      <Field
        label="Midlertidig adgangskode"
        hint="Mindst 8 tegn. Giv den til brugeren personligt."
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
      <RoleCheckboxes
        selected={roles}
        onChange={setRoles}
        error={failure === 'no-role' ? 'Vælg mindst én rolle.' : null}
      />
      {failure && failure !== 'no-role' && failure !== 'email-taken' && (
        <FailureBanner offline={failure === 'unavailable'}>{failureText[failure]}</FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Opretter …' : 'Opret bruger'}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
