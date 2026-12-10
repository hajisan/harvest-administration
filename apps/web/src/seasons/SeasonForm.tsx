import { useId, useState, type FormEvent } from 'react'
import { FIRST_WEEK, LAST_WEEK, parseWeeks } from '../weeks/weeks'
import type { Season, SeasonInput, SeasonsFailure, SeasonsResult } from './seasonsApi'
import { failureText } from './failureText'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 40

type FormProblem = 'name-missing' | 'weeks-missing' | 'weeks-range'

const messages: Record<SeasonsFailure | FormProblem, string> = {
  ...failureText,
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
  const idPrefix = useId()
  const [name, setName] = useState(season?.name ?? '')
  const [fromWeek, setFromWeek] = useState(season?.fromWeek.toString() ?? '')
  const [toWeek, setToWeek] = useState(season?.toWeek.toString() ?? '')
  const [failure, setFailure] = useState<SeasonsFailure | FormProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const title = season ? `Ret ${season.name}` : 'Ny sæson'
  const weeksInvalid = failure === 'weeks-missing' || failure === 'weeks-range'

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

  return (
    <form onSubmit={handleSubmit} className="form panel" aria-label={title} noValidate>
      <h3>{title}</h3>
      <label className="field">
        <span>Navn</span>
        <input
          name="name"
          autoComplete="off"
          required
          maxLength={MAX_NAME_LENGTH}
          aria-invalid={failure === 'name-missing' || failure === 'name-taken'}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <fieldset className="choices week-range" aria-describedby={`${idPrefix}-weeks-hint`}>
        <legend>Uger</legend>
        <label className="field">
          <span>Fra uge</span>
          <input
            name="fromWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={weeksInvalid}
            value={fromWeek}
            onChange={(event) => setFromWeek(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Til uge</span>
          <input
            name="toWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={weeksInvalid}
            value={toWeek}
            onChange={(event) => setToWeek(event.target.value)}
          />
        </label>
        <small id={`${idPrefix}-weeks-hint`}>
          Ugenumre efter ISO 8601. Er til uge lavere end fra uge, går sæsonen over nytår og hører
          til det år, den starter i. Uge 53 betyder årets sidste uge.
        </small>
      </fieldset>
      {failure && (
        <p role="alert" className="alert">
          {messages[failure]}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Annuller
        </button>
      </div>
    </form>
  )
}
