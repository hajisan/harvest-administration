import { useState, type FormEvent } from 'react'
import { Navigate, useNavigate } from 'react-router'
import type { LoginFailure } from '../auth/authApi'
import { useAuth, type LogoutNotice } from '../auth/AuthContext'
import { startPageFor } from '../auth/startPage'

const failureText: Record<LoginFailure, string> = {
  'wrong-credentials': 'Forkert e-mail eller adgangskode.',
  blocked: 'For mange forsøg. Vent et par minutter, og prøv igen.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

const noticeText: Record<LogoutNotice, string> = {
  'session-ended': 'Du er blevet logget ud. Log ind igen.',
  'own-roles-changed': 'Dine roller er ændret. Log ind igen.',
}

export function LoginPage() {
  const { user, logIn, notice } = useAuth()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [failure, setFailure] = useState<LoginFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)

  if (user) return <Navigate to={startPageFor(user.roles)} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setSubmitting(true)
    setFailure(null)
    const result = await logIn(email.trim(), password)
    setSubmitting(false)
    if (result.ok) {
      navigate(startPageFor(result.user.roles), { replace: true })
    } else {
      setFailure(result.reason)
      setPassword('')
    }
  }

  return (
    <main className="login">
      <h1>Høstadministration</h1>
      {notice && (
        <p role="status" className="notice">
          {noticeText[notice]}
        </p>
      )}
      <form onSubmit={handleSubmit} className="form">
        <label className="field">
          <span>E-mail</span>
          <input
            type="email"
            name="email"
            autoComplete="username"
            autoCapitalize="none"
            required
            value={email}
            onChange={(event) => setEmail(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Adgangskode</span>
          <input
            type="password"
            name="password"
            autoComplete="current-password"
            required
            value={password}
            onChange={(event) => setPassword(event.target.value)}
          />
        </label>
        {failure && (
          <p role="alert" className="alert">
            {failureText[failure]}
          </p>
        )}
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Logger ind …' : 'Log ind'}
        </button>
      </form>
    </main>
  )
}
