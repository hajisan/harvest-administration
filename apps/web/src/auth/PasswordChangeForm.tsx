import { CircleX, TriangleAlert, WifiOff } from 'lucide-react'
import { useEffect, useRef, useState, type FormEvent, type ReactNode } from 'react'
import { useQueueState, useWeighingQueue } from '../offline/QueueContext'
import { useShellNotice } from '../shell/shellNotice'
import { Banner } from '../ui/Banner'
import { PasswordField } from '../ui/PasswordField'
import { useAuth } from './AuthContext'
import {
  checkNewPassword,
  passwordProblemText,
  passwordUncertainText,
  type PasswordProblem,
} from './passwordText'

interface Props {
  /** The form's name for screen readers. */
  name: string
  /** What the password being replaced is called: «Midlertidig» or «Nuværende». */
  currentLabel: string
  /** The same word in a sentence: «den midlertidige adgangskode». */
  current: string
  className?: string
  /** `leftPage` when the user went to another page before the answer came. */
  onChanged?(leftPage: boolean): void
  /** What stands between the fields and the buttons. */
  note?: ReactNode
  actions(submitting: boolean): ReactNode
}

/** Which field a problem belongs to. The rest are shown in a banner over the buttons. */
const fieldOf: Partial<Record<PasswordProblem, 'current' | 'new' | 'repeated'>> = {
  'wrong-current': 'current',
  'too-short': 'new',
  unchanged: 'new',
  mismatch: 'repeated',
}

/**
 * The current password and a new one twice, for a temporary password (US-AU-03) and for a change
 * the user asks for (US-AU-05).
 *
 * What is typed is only in this component's memory. It is never put in the drafts, the device's
 * storage or the address, and is gone when the page is left.
 */
export function PasswordChangeForm({
  name,
  currentLabel,
  current,
  className,
  onChanged,
  note,
  actions,
}: Props) {
  const { changePassword, passwordUncertain } = useAuth()
  const queue = useWeighingQueue()
  const { connected } = useQueueState()
  const tellShell = useShellNotice()
  const [currentPassword, setCurrentPassword] = useState('')
  const [newPassword, setNewPassword] = useState('')
  const [repeated, setRepeated] = useState('')
  const [problem, setProblem] = useState<PasswordProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const onPage = useRef(false)

  useEffect(() => {
    onPage.current = true
    return () => {
      onPage.current = false
    }
  }, [])

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const mistake = checkNewPassword(currentPassword, newPassword, repeated)
    if (mistake) {
      setProblem(mistake)
      return
    }
    const wasOffline = isOffline(problem)
    setSubmitting(true)
    setProblem(null)
    const result = await changePassword(currentPassword, newPassword)
    setSubmitting(false)
    if (result.ok) {
      // The session has a new id. A weighing sent with the old one was refused, and a queue that
      // waited for the user's own password does not start by itself, so it is asked to go on.
      void queue.sendNow()
      onChanged?.(!onPage.current)
      return
    }
    const { reason } = result
    if (reason === 'session-ended') return
    if (reason === 'unavailable') queue.noteUnreachable()
    if (!onPage.current) {
      tellShell({ text: passwordProblemText(reason, current), offline: reason === 'unavailable' })
      return
    }
    setProblem(wasOffline && reason === 'unavailable' ? 'still-unavailable' : reason)
    if (reason === 'wrong-current') setCurrentPassword('')
  }

  const errorFor = (field: 'current' | 'new' | 'repeated') =>
    problem && fieldOf[problem] === field ? passwordProblemText(problem, current) : null

  return (
    <form
      onSubmit={handleSubmit}
      className={`app-form${className ? ` ${className}` : ''}`}
      aria-label={name}
      noValidate
    >
      <PasswordField
        label={`${currentLabel} adgangskode`}
        name="currentPassword"
        autoComplete="current-password"
        required
        error={errorFor('current')}
        value={currentPassword}
        onChange={(event) => setCurrentPassword(event.target.value)}
      />
      <PasswordField
        label="Ny adgangskode"
        hint="8–64 tegn."
        name="newPassword"
        autoComplete="new-password"
        required
        minLength={8}
        maxLength={64}
        error={errorFor('new')}
        value={newPassword}
        onChange={(event) => setNewPassword(event.target.value)}
      />
      <PasswordField
        label="Gentag ny adgangskode"
        name="repeatedPassword"
        autoComplete="new-password"
        required
        maxLength={64}
        error={errorFor('repeated')}
        value={repeated}
        onChange={(event) => setRepeated(event.target.value)}
      />
      {note}
      {passwordUncertain && (
        <Banner tone="warn" icon={TriangleAlert}>
          {passwordUncertainText}
        </Banner>
      )}
      {!connected && (
        <NoConnection
          failure={problem && isOffline(problem) ? passwordProblemText(problem, current) : null}
        />
      )}
      {(problem === 'blocked' || problem === 'invalid') && (
        <Banner tone="danger" icon={CircleX}>
          {passwordProblemText(problem, current)}
        </Banner>
      )}
      {actions(submitting)}
    </form>
  )
}

function isOffline(problem: PasswordProblem | null) {
  return problem === 'unavailable' || problem === 'still-unavailable'
}

/** Shown from the start without a connection, and gone when it returns. */
function NoConnection({ failure }: { failure: string | null }) {
  return (
    <Banner tone={failure ? 'danger' : 'info'} icon={WifiOff}>
      {failure ?? 'Der er ingen forbindelse. Adgangskoden kan først skiftes, når den er tilbage.'}
    </Banner>
  )
}
