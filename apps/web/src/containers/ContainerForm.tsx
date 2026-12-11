import { useId, useState, type FormEvent } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field, FieldError } from '../ui/Field'
import { ContainerIcon } from './ContainerIcon'
import { containerIconKeys, containerIconLabels, type ContainerIconKey } from './containerIcons'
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
  const iconLabelId = useId()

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

  const nameError =
    failure === 'name-missing'
      ? problemText['name-missing']
      : failure === 'name-taken'
        ? failureText['name-taken']
        : null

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
      <Field
        label="Tara (egenvægt)"
        unit="g"
        hint="I gram. Trækkes fra, når der vejes. Gamle vejninger beholder den tara, de blev vejet med."
        name="tareGrams"
        type="text"
        inputMode="numeric"
        pattern="[0-9]*"
        autoComplete="off"
        required
        error={failure === 'tare-invalid' ? problemText['tare-invalid'] : null}
        value={tare}
        onChange={(event) => setTare(event.target.value)}
      />
      <div className="hv-field">
        <span className="app-group-label" id={iconLabelId}>
          Ikon
        </span>
        <div className="hv-tiles" role="radiogroup" aria-labelledby={iconLabelId}>
          {containerIconKeys.map((key) => (
            <button
              key={key}
              type="button"
              className="hv-tile"
              role="radio"
              value={key}
              aria-checked={icon === key}
              aria-label={containerIconLabels[key]}
              onClick={() => setIcon(key)}
            >
              <ContainerIcon icon={key} />
            </button>
          ))}
        </div>
        {failure === 'icon-missing' && <FieldError>{problemText['icon-missing']}</FieldError>}
      </div>
      {failure && !(failure in problemText) && failure !== 'name-taken' && (
        <FailureBanner offline={failure === 'unavailable'}>
          {failureText[failure as ContainersFailure]}
        </FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem beholder'}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
