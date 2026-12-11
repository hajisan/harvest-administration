import { CircleX, KeyRound, WifiOff } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import type { PasswordChangeFailure } from '../auth/authApi'
import { useAuth } from '../auth/AuthContext'
import { startPageFor } from '../auth/startPage'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Stalks } from '../ui/Stalks'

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

type Failure = keyof typeof failureText

/** Which field a failure belongs to. The rest are shown in a banner over the buttons. */
const fieldOf: Partial<Record<Failure, 'current' | 'new' | 'repeated'>> = {
  'wrong-current': 'current',
  'too-short': 'new',
  unchanged: 'new',
  mismatch: 'repeated',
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
  const [failure, setFailure] = useState<Failure | null>(null)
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

  const errorFor = (field: 'current' | 'new' | 'repeated') =>
    failure && fieldOf[failure] === field ? failureText[failure] : null

  return (
    <main className="app-login">
      <div className="app-login-card">
        <Stalks />
        <h1 className="title-2">Vælg din egen adgangskode</h1>
        <Banner tone="info" icon={KeyRound}>
          Du er logget ind med en midlertidig adgangskode. Vælg en ny, som kun du kender, før du
          fortsætter.
        </Banner>
        <form onSubmit={handleSubmit} className="app-form" aria-label="Vælg adgangskode" noValidate>
          <Field
            label="Midlertidig adgangskode"
            type="password"
            name="currentPassword"
            autoComplete="current-password"
            required
            error={errorFor('current')}
            value={currentPassword}
            onChange={(event) => setCurrentPassword(event.target.value)}
          />
          <Field
            label="Ny adgangskode"
            hint="8–64 tegn."
            type="password"
            name="newPassword"
            autoComplete="new-password"
            required
            minLength={8}
            maxLength={64}
            error={errorFor('new')}
            value={newPassword}
            onChange={(event) => setNewPassword(event.target.value)}
          />
          <Field
            label="Gentag ny adgangskode"
            type="password"
            name="repeatedPassword"
            autoComplete="new-password"
            required
            maxLength={64}
            error={errorFor('repeated')}
            value={repeated}
            onChange={(event) => setRepeated(event.target.value)}
          />
          {failure && !fieldOf[failure] && (
            <Banner tone="danger" icon={failure === 'unavailable' ? WifiOff : CircleX}>
              {failureText[failure]}
            </Banner>
          )}
          <Button type="submit" variant="primary" large block disabled={submitting}>
            {submitting ? 'Gemmer …' : 'Gem og fortsæt'}
          </Button>
          <Button block onClick={handleLogout}>
            Log ud
          </Button>
        </form>
      </div>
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
