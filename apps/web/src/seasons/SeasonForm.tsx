import { useState, type FormEvent } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field, FieldError } from '../ui/Field'
import { FIRST_WEEK, LAST_WEEK, parseWeeks } from '../weeks/weeks'
import type { Season, SeasonInput, SeasonsFailure, SeasonsResult } from './seasonsApi'
import { failureText } from './failureText'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 40

type FormProblem = 'name-missing' | 'weeks-missing' | 'weeks-range'

const problemText: Record<FormProblem, string> = {
  'name-missing': 'Skriv sæsonens navn.',
  'weeks-missing': 'Udfyld både fra uge og til uge.',
  'weeks-range': `Ugerne skal være hele tal fra ${FIRST_WEEK} til ${LAST_WEEK}.`,
}

interface Props {
  /** The season being changed, or undefined for a new one. */
  season?: Season
  save(input: SeasonInput): Promise<SeasonsResult<Season>>
  onSaved(season: Season): void
  onCancel(): void
  onSessionEnded(): void
}

/** Creates or changes a season: its name and the ISO weeks it runs from and to. */
export function SeasonForm({ season, save, onSaved, onCancel, onSessionEnded }: Props) {
  const [name, setName] = useState(season?.name ?? '')
  const [fromWeek, setFromWeek] = useState(season?.fromWeek.toString() ?? '')
  const [toWeek, setToWeek] = useState(season?.toWeek.toString() ?? '')
  const [failure, setFailure] = useState<SeasonsFailure | FormProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const title = season ? `Ret ${season.name}` : 'Ny sæson'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setFailure('name-missing')
      return
    }
    const weeks = parseWeeks(fromWeek, toWeek)
    if (!weeks.ok) {
      // Unlike a crop's expected weeks, a season needs both.
      setFailure(weeks.reason === 'weeks-pair' ? 'weeks-missing' : 'weeks-range')
      return
    }
    if (weeks.fromWeek === undefined || weeks.toWeek === undefined) {
      setFailure('weeks-missing')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save({
      name: name.trim(),
      fromWeek: weeks.fromWeek,
      toWeek: weeks.toWeek,
    })
    setSubmitting(false)
    if (result.ok) onSaved(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  const nameError =
    failure === 'name-missing'
      ? problemText['name-missing']
      : failure === 'name-taken'
        ? failureText['name-taken']
        : null
  const weeksError = failure === 'weeks-missing' || failure === 'weeks-range'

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
      <div className="app-field-row">
        <Field
          label="Fra uge"
          name="fromWeek"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          aria-invalid={weeksError || undefined}
          value={fromWeek}
          onChange={(event) => setFromWeek(event.target.value)}
        />
        <Field
          label="Til uge"
          name="toWeek"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          aria-invalid={weeksError || undefined}
          value={toWeek}
          onChange={(event) => setToWeek(event.target.value)}
        />
      </div>
      {weeksError && <FieldError>{problemText[failure]}</FieldError>}
      <p className="app-muted">
        Ugenumre efter ISO 8601. Er til uge lavere end fra uge, går sæsonen over nytår og hører til
        det år, den starter i. Uge 53 betyder årets sidste uge.
      </p>
      {failure && !(failure in problemText) && failure !== 'name-taken' && (
        <FailureBanner offline={failure === 'unavailable'}>
          {failureText[failure as SeasonsFailure]}
        </FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem sæson'}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
