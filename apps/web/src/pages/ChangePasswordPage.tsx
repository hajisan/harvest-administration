import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import type { PasswordChangeFailure } from '../auth/authApi'
import { useAuth } from '../auth/AuthContext'
import { startPageFor } from '../auth/startPage'

/** What the user is told. `session-ended` never shows here: the app goes to login. */
const failureText: Record<PasswordChangeFailure | 'mismatch' | 'unchanged' | 'too-short', string> =
  {
    'wrong-current': 'Den midlertidige adgangskode er forkert.',
    invalid: 'Den nye adgangskode skal have 8–64 tegn og være en anden end den midlertidige.',
    blocked: 'For mange forsøg. Vent et par minutter, og prøv igen.',
    'session-ended': 'Du er blevet logget ud.',
    unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
    mismatch: 'De to nye adgangskoder er ikke ens.',
    unchanged: 'Den nye adgangskode skal være en anden end den midlertidige.',
    'too-short': 'Den nye adgangskode skal have mindst 8 tegn.',
  }

/**
 * A user who logged in with a temporary password from an administrator chooses their own before
 * they can continue (US-AU-03).
 */
export function ChangePasswordPage() {
  const { user, changePassword, logOut } = useAuth()
  const navigate = useNavigate()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [failure, setFailure] = useState<keyof typeof failureText | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (!user) return null
  if (!user.mustChangePassword) return <Navigate to={startPageFor(user.roles)} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const problem = checkLocally(currentPassword, newPassword, repeated)
    if (problem) {
      setFailure(problem)
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await changePassword(currentPassword, newPassword)
    setSubmitting(false)
    if (result.ok) {
      navigate(startPageFor(result.user.roles), { replace: true })
    } else if (result.reason !== 'session-ended') {
      setFailure(result.reason)
      if (result.reason === 'wrong-current') setCurrentPassword('')
    }
  }

  async function handleLogout() {
    try {
      await logOut()
    } catch {
      // The session may still be alive on the server, so the user must not think they are out.
      setFailure('unavailable')
    }
  }

  return (
    <main className="login">
      <h1>Vælg din egen adgangskode</h1>
      <p className="notice">
        Du er logget ind med en midlertidig adgangskode. Vælg en ny, som kun du kender, før du
        fortsætter.
      </p>
      <form onSubmit={handleSubmit} className="form" aria-label="Vælg adgangskode">
        <label className="field">
          <span>Midlertidig adgangskode</span>
          <input
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            required
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
        </label>
        <label className="field">
          <span>
            Ny adgangskode <small>8–64 tegn</small>
          </span>
          <input
            type="password"
            name="newPassword"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={64}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Gentag ny adgangskode</span>
          <input
            type="password"
            name="repeatedPassword"
            autoComplete="new-password"
            required
            maxLength={64}
            value={repeated}
            onChange={(event) => setRepeated(event.target.value)}
          />
        </label>
        {failure && (
          <p role="alert" className="alert">
            {failureText[failure]}
          </p>
        )}
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem og fortsæt'}
        </button>
        <button type="button" className="button" onClick={handleLogout}>
          Log ud
        </button>
      </form>
    </main>
  )
}

/** Mistakes the user can be told about without asking the server. The server checks them too. */
function checkLocally(current: string, next: string, repeated: string) {
  if (next.length < 8) return 'too-short' as const
  if (next !== repeated) return 'mismatch' as const
  if (next === current) return 'unchanged' as const
  return null
}
