import { useState, type FormEvent } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import type { CropsFailure, CropsResult } from './cropsApi'

/** Matches the API's limit for category and plant family names. */
const MAX_NAME_LENGTH = 40

interface Named {
  id: string
  name: string
}

interface Props<T extends Named> {
  /** "Ny kategori" or "Omdøb Kål": the form's heading and name. */
  title: string
  /** "Opret kategori" or "Gem navn". */
  submitLabel: string
  initial?: string
  failureText: Record<CropsFailure, string>
  save(name: string): Promise<CropsResult<T>>
  onSaved(item: T): void
  onCancel(): void
  onSessionEnded(): void
}

/** Creates or renames a category or a plant family: only a name. */
export function NameForm<T extends Named>({
  title,
  submitLabel,
  initial = '',
  failureText,
  save,
  onSaved,
  onCancel,
  onSessionEnded,
}: Props<T>) {
  const [name, setName] = useState(initial)
  const [failure, setFailure] = useState<CropsFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setFailure('invalid')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save(name.trim())
    setSubmitting(false)
    if (result.ok) onSaved(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  const nameError = failure === 'invalid' || failure === 'name-taken' ? failureText[failure] : null

  return (
    <form onSubmit={handleSubmit} className="app-form" aria-label={title} noValidate>
      <h3 className="title-2">{title}</h3>
      <Field
        label="Navn"
        name="name"
        autoComplete="off"
        required
        maxLength={MAX_NAME_LENGTH}
        error={nameError}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      {failure && !nameError && (
        <FailureBanner offline={failure === 'unavailable'}>{failureText[failure]}</FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : submitLabel}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
