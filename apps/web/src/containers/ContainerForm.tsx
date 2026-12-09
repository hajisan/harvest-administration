import { useState, type FormEvent } from 'react'
import { ContainerIcon } from './ContainerIcon'
import { containerIconKeys, type ContainerIconKey } from './containerIcons'
import type {
  Container,
  ContainerInput,
  ContainersFailure,
  ContainersResult,
} from './containersApi'
import { failureText } from './failureText'
import { MAX_TARE_GRAMS, parseTare } from './tare'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 40

type FormProblem = 'name-missing' | 'tare-invalid' | 'icon-missing'

const problemText: Record<FormProblem, string> = {
  'name-missing': 'Skriv beholderens navn.',
  'tare-invalid': `Taraen skal være et helt antal gram fra 1 til ${MAX_TARE_GRAMS.toLocaleString('da-DK')}.`,
  'icon-missing': 'Vælg et ikon.',
}

interface Props {
  /** The container being changed, or undefined for a new one. */
  container?: Container
  save(input: ContainerInput): Promise<ContainersResult<Container>>
  onSaved(container: Container): void
  onCancel(): void
  onSessionEnded(): void
}

/** Creates or changes a container: name, tare in grams and an icon from the fixed set. */
export function ContainerForm({ container, save, onSaved, onCancel, onSessionEnded }: Props) {
  const [name, setName] = useState(container?.name ?? '')
  const [tare, setTare] = useState(container ? String(container.tareGrams) : '')
  const [icon, setIcon] = useState<ContainerIconKey | null>(container?.icon ?? null)
  const [failure, setFailure] = useState<ContainersFailure | FormProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const title = container ? `Ret ${container.name}` : 'Ny beholder'
  const idPrefix = container ? `container-${container.id}` : 'new-container'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const tareGrams = parseTare(tare)
    const problem = !name.trim()
      ? 'name-missing'
      : tareGrams === null
        ? 'tare-invalid'
        : !icon
          ? 'icon-missing'
          : null
    if (problem || tareGrams === null || !icon) {
      setFailure(problem)
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save({ name: name.trim(), icon, tareGrams })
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
      <div className="field">
        <label htmlFor={`${idPrefix}-tare`}>Tara (egenvægt)</label>
        <div className="input-with-unit">
          <input
            id={`${idPrefix}-tare`}
            name="tareGrams"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            required
            aria-invalid={failure === 'tare-invalid'}
            aria-describedby={`${idPrefix}-tare-hint`}
            value={tare}
            onChange={(event) => setTare(event.target.value)}
          />
          <span aria-hidden="true">g</span>
        </div>
        <small id={`${idPrefix}-tare-hint`}>
          I gram. Trækkes fra, når der vejes. Gamle vejninger beholder den tara, de blev vejet med.
        </small>
      </div>
      <fieldset className="choices icon-choices">
        <legend>Ikon</legend>
        {containerIconKeys.map((key) => (
          <label key={key} className="choice icon-choice">
            <input
              type="radio"
              name={`${idPrefix}-icon`}
              value={key}
              checked={icon === key}
              onChange={() => setIcon(key)}
            />
            <ContainerIcon icon={key} />
          </label>
        ))}
      </fieldset>
      {failure && (
        <p role="alert" className="alert">
          {isFormProblem(failure) ? problemText[failure] : failureText[failure]}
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

function isFormProblem(failure: ContainersFailure | FormProblem): failure is FormProblem {
  return failure in problemText
}
