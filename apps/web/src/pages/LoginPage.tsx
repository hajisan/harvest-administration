import { CircleX, Info, LockKeyhole, TriangleAlert, WifiOff } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import type { LoginFailure } from '../auth/authApi'
import { useAuth, type LogoutNotice } from '../auth/AuthContext'
import { passwordUncertainText } from '../auth/passwordText'
import { landingPageFor } from '../auth/startPage'
import { Banner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import type { Glyph } from '../ui/Icon'
import { PasswordField } from '../ui/PasswordField'
import { Stalks } from '../ui/Stalks'

const failureText: Record<LoginFailure, string> = {
  'wrong-credentials': 'Forkert e-mail eller adgangskode.',
  blocked: 'For mange forsøg. Vent et par minutter, og prøv igen.',
  refused: 'Du blev ikke logget ind. Det skyldes ikke din adgangskode. Prøv igen.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

const failureIcon: Record<LoginFailure, Glyph> = {
  'wrong-credentials': CircleX,
  blocked: CircleX,
  refused: CircleX,
  unavailable: WifiOff,
}

const noticeText: Record<LogoutNotice, string> = {
  'session-ended': 'Du er blevet logget ud. Log ind igen.',
  'own-roles-changed': 'Dine roller er ændret. Log ind igen.',
}

const noticeIcon: Record<LogoutNotice, Glyph> = {
  'session-ended': LockKeyhole,
  'own-roles-changed': Info,
}

/** The login card: the product's name over the stalks, because this is where one finds one's way. */
export function LoginPage() {
  const { user, logIn, notice, passwordUncertain } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<LoginFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to={landingPageFor(user)} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setFailure(null)
    const result = await logIn(email.trim(), password)
    setSubmitting(false)
    if (result.ok) {
      navigate(landingPageFor(result.user), { replace: true })
    } else {
      setFailure(result.reason)
      setPassword('')
    }
  }

  return (
    <main className="app-login">
      <div className="app-login-card">
        <Stalks />
        <h1 className="title-1">Høst</h1>
        {notice && (
          <Banner tone="info" icon={noticeIcon[notice]}>
            {noticeText[notice]}
          </Banner>
        )}
        {passwordUncertain && (
          <Banner tone="warn" icon={TriangleAlert}>
            {passwordUncertainText}
          </Banner>
        )}
        <form onSubmit={handleSubmit} className="app-form">
          <Field
            label="E-mail"
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
          <PasswordField
            label="Adgangskode"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
          {failure && (
            <Banner tone="danger" icon={failureIcon[failure]}>
              {failureText[failure]}
            </Banner>
          )}
          <Button type="submit" variant="primary" large block disabled={submitting}>
            {submitting ? 'Logger ind …' : 'Log ind'}
          </Button>
          <p className="app-form-hint">Glemt adgangskode? Kontakt en administrator.</p>
        </form>
      </div>
    </main>
  )
}
