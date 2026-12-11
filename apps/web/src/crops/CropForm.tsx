import { useId, useState, type FormEvent } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Checkbox } from '../ui/Checkbox'
import { Field, FieldError } from '../ui/Field'
import { SelectButton } from '../ui/SelectButton'
import { FIRST_WEEK, LAST_WEEK, parseWeeks } from '../weeks/weeks'
import { cropLabel } from './cropText'
import type { Category, Crop, CropInput, CropsFailure, CropsResult, PlantFamily } from './cropsApi'
import { cropFailureText } from './failureText'

/** Match the API's limits, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 60
const MAX_VARIETY_LENGTH = 60

type FormProblem = 'name-missing' | 'category-missing' | 'weeks-pair' | 'weeks-range'

const problemText: Record<FormProblem, string> = {
  'name-missing': 'Skriv afgrødens navn.',
  'category-missing': 'Vælg en kategori.',
  'weeks-pair': 'Udfyld både fra uge og til uge, eller lad begge være tomme.',
  'weeks-range': `Ugerne skal være hele tal fra ${FIRST_WEEK} til ${LAST_WEEK}.`,
}

interface Props {
  /** The crop being changed, or undefined for a new one. */
  crop?: Crop
  categories: Category[]
  plantFamilies: PlantFamily[]
  containers: Container[]
  save(input: CropInput): Promise<CropsResult<Crop>>
  onSaved(crop: Crop): void
  onCancel(): void
  onSessionEnded(): void
}

/**
 * Creates or changes a crop: name, variety, category, plant family, expected weeks and the
 * containers it can be chosen in. Only category and name are required (docs/design/data-model.md,
 * D8).
 */
export function CropForm({
  crop,
  categories,
  plantFamilies,
  containers,
  save,
  onSaved,
  onCancel,
  onSessionEnded,
}: Props) {
  const [name, setName] = useState(crop?.name ?? '')
  const [variety, setVariety] = useState(crop?.variety ?? '')
  const [categoryId, setCategoryId] = useState(crop?.categoryId ?? '')
  const [plantFamilyId, setPlantFamilyId] = useState(crop?.plantFamilyId ?? '')
  const [fromWeek, setFromWeek] = useState(crop?.expectedFromWeek?.toString() ?? '')
  const [toWeek, setToWeek] = useState(crop?.expectedToWeek?.toString() ?? '')
  const [containerIds, setContainerIds] = useState<string[]>(crop?.containerIds ?? [])
  const [failure, setFailure] = useState<CropsFailure | FormProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const title = crop ? `Ret ${cropLabel(crop)}` : 'Ny afgrøde'
  const containersLabelId = useId()

  function toggleContainer(id: string, checked: boolean) {
    setContainerIds((current) => (checked ? [...current, id] : current.filter((c) => c !== id)))
  }

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const weeks = parseWeeks(fromWeek, toWeek)
    const problem: FormProblem | null = !name.trim()
      ? 'name-missing'
      : !categoryId
        ? 'category-missing'
        : weeks.ok
          ? null
          : weeks.reason
    if (problem || !weeks.ok) {
      setFailure(problem)
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save({
      name: name.trim(),
      variety: variety.trim() || undefined,
      categoryId,
      plantFamilyId: plantFamilyId || undefined,
      expectedFromWeek: weeks.fromWeek,
      expectedToWeek: weeks.toWeek,
      // Only containers that still exist, in the order they are listed.
      containerIds: containers.map((c) => c.id).filter((id) => containerIds.includes(id)),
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
        ? cropFailureText['name-taken']
        : null
  const weeksError = failure === 'weeks-pair' || failure === 'weeks-range'

  return (
    <form onSubmit={handleSubmit} className="app-form" aria-label={title} noValidate>
      <h3 className="title-2">{title}</h3>
      <div className="app-field-row">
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
          label="Sort (valgfri)"
          name="variety"
          autoComplete="off"
          maxLength={MAX_VARIETY_LENGTH}
          aria-invalid={failure === 'name-taken' || undefined}
          value={variety}
          onChange={(event) => setVariety(event.target.value)}
        />
      </div>
      <div className="app-field-row">
        <SelectButton
          label="Kategori"
          name="categoryId"
          value={categoryId}
          options={[
            { value: '', label: 'Vælg kategori' },
            ...categories.map((category) => ({ value: category.id, label: category.name })),
          ]}
          error={failure === 'category-missing' ? problemText['category-missing'] : null}
          onChange={setCategoryId}
        />
        <SelectButton
          label="Plantefamilie (valgfri)"
          name="plantFamilyId"
          value={plantFamilyId}
          options={[
            { value: '', label: 'Ingen plantefamilie' },
            ...plantFamilies.map((family) => ({ value: family.id, label: family.name })),
          ]}
          onChange={setPlantFamilyId}
        />
      </div>
      <div className="app-field-row">
        <Field
          label="Fra uge"
          name="expectedFromWeek"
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
          name="expectedToWeek"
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
        Forventet sæson i ugenumre, valgfri. Til uge må være lavere end fra uge, hvis sæsonen går
        hen over nytår.
      </p>
      <div className="app-choices" role="group" aria-labelledby={containersLabelId}>
        <span className="app-group-label" id={containersLabelId}>
          Beholdere
        </span>
        {containers.length === 0 && <p className="app-muted">Der er ingen beholdere endnu.</p>}
        {containers.map((container) => (
          <Checkbox
            key={container.id}
            checked={containerIds.includes(container.id)}
            onChange={(checked) => toggleContainer(container.id, checked)}
          >
            <span className="app-check-label">
              <ContainerDrawing icon={container.icon} />
              {container.name}
            </span>
          </Checkbox>
        ))}
        <small className="app-muted">
          Kun de valgte beholdere kan vælges for afgrøden i høstlisten og bestillinger.
        </small>
      </div>
      {failure && !(failure in problemText) && failure !== 'name-taken' && (
        <FailureBanner offline={failure === 'unavailable'}>
          {cropFailureText[failure as CropsFailure]}
        </FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem afgrøde'}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
