import { useId, useState, type FormEvent } from 'react'
import { containerInText } from '../harvestplans/planText'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ChoiceChips } from '../ui/ChoiceChips'
import { Field, FieldError } from '../ui/Field'
import { SelectButton } from '../ui/SelectButton'
import { ContainerIcon } from './ContainerIcon'
import { containerIconKeys, containerIconLabels, type ContainerIconKey } from './containerIcons'
import type {
  Container,
  ContainerInput,
  ContainersFailure,
  ContainersResult,
} from './containersApi'
import { failureText } from './failureText'
import { fractionChoices, sameFraction, type Fraction } from './fractions'
import { MAX_TARE_GRAMS, parseTare } from './tare'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 40

type FormProblem = 'name-missing' | 'tare-invalid' | 'icon-missing' | 'fraction-missing'

const problemText: Record<FormProblem, string> = {
  'name-missing': 'Skriv beholderens navn.',
  'tare-invalid': `Taraen skal være et helt antal gram fra 1 til ${MAX_TARE_GRAMS.toLocaleString('da-DK')}.`,
  'icon-missing': 'Vælg et ikon.',
  'fraction-missing': 'Vælg, hvor meget den tæller som.',
}

/** The value of "Tæller som" when the container counts as no other. */
const NONE = ''

interface Props {
  /** The container being changed, or undefined for a new one. */
  container?: Container
  /** Every container in the organisation, for "Tæller som". */
  containers: readonly Container[]
  save(input: ContainerInput): Promise<ContainersResult<Container>>
  onSaved(container: Container): void
  onCancel(): void
  onSessionEnded(): void
}

/**
 * Creates or changes a container: name, tare in grams, an icon from the fixed set, and optionally
 * the container it counts as a fraction of, e.g. a half crate as ½ crate (US-BE-01 AC14).
 */
export function ContainerForm({
  container,
  containers,
  save,
  onSaved,
  onCancel,
  onSessionEnded,
}: Props) {
  const [name, setName] = useState(container?.name ?? '')
  const [tare, setTare] = useState(container ? String(container.tareGrams) : '')
  const [icon, setIcon] = useState<ContainerIconKey | null>(container?.icon ?? null)
  const [countsAsId, setCountsAsId] = useState(container?.countsAs?.containerId ?? NONE)
  const [fraction, setFraction] = useState<Fraction | undefined>(container?.countsAs)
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
          : countsAsId !== NONE && fraction === undefined
            ? 'fraction-missing'
            : null
    if (problem || tareGrams === null || !icon) {
      setFailure(problem)
      return
    }
    setSubmitting(true)
    setFailure(null)
    const countsAs =
      countsAsId !== NONE && fraction !== undefined
        ? {
            containerId: countsAsId,
            numerator: fraction.numerator,
            denominator: fraction.denominator,
          }
        : undefined
    const result = await save({ name: name.trim(), icon, tareGrams, countsAs })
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
      <CountsAs
        container={container}
        containers={containers}
        countsAsId={countsAsId}
        fraction={fraction}
        fractionMissing={failure === 'fraction-missing'}
        onChooseContainer={(id) => {
          setCountsAsId(id)
          if (id === NONE) setFraction(undefined)
        }}
        onChooseFraction={(chosen) => {
          setFraction(chosen)
          if (failure === 'fraction-missing') setFailure(null)
        }}
      />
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

interface CountsAsProps {
  container: Container | undefined
  containers: readonly Container[]
  countsAsId: string
  fraction: Fraction | undefined
  fractionMissing: boolean
  onChooseContainer(id: string): void
  onChooseFraction(fraction: Fraction): void
}

/**
 * "Tæller som": the container this one counts as, and how much of it (D9). Only one level: a
 * container that counts as another cannot be chosen, and a container that others count as cannot
 * itself count as another.
 */
function CountsAs({
  container,
  containers,
  countsAsId,
  fraction,
  fractionMissing,
  onChooseContainer,
  onChooseFraction,
}: CountsAsProps) {
  const countedAsByOthers =
    container !== undefined &&
    containers.some((other) => other.countsAs?.containerId === container.id)
  if (countedAsByOthers) {
    return (
      <p className="app-form-hint">
        Andre beholdere tæller som en del af {containerInText(container)}, så den kan ikke selv
        tælle som en anden.
      </p>
    )
  }
  const choices = containers.filter(
    (other) => other.id !== container?.id && (!other.countsAs || other.id === countsAsId),
  )
  const target = containers.find((other) => other.id === countsAsId)
  return (
    <>
      <SelectButton
        label="Tæller som (valgfri)"
        name="countsAsContainerId"
        value={countsAsId}
        options={[
          { value: NONE, label: 'Ingen anden beholder' },
          ...choices.map((other) => ({ value: other.id, label: other.name })),
        ]}
        hint="Bruges til at regne ud, hvor meget der er tilbage at bestille. Fx tæller en halv kasse som ½ kasse."
        onChange={onChooseContainer}
      />
      {target && (
        <ChoiceChips
          label={`Andel af ${containerInText(target)}`}
          options={fractionChoices.map((choice) => ({
            value: fractionKey(choice),
            label: choice.label,
          }))}
          value={fraction && fractionKey(fraction)}
          onChange={(key) => {
            const chosen = fractionChoices.find((choice) => fractionKey(choice) === key)
            if (chosen) onChooseFraction(chosen)
          }}
        />
      )}
      {target && fractionMissing && <FieldError>{problemText['fraction-missing']}</FieldError>}
    </>
  )
}

/** The same key for equal fractions, so a stored 1/2 marks the "½" chip. */
function fractionKey(fraction: Fraction): string {
  const choice = fractionChoices.find((candidate) => sameFraction(candidate, fraction))
  const { numerator, denominator } = choice ?? fraction
  return `${numerator}/${denominator}`
}
