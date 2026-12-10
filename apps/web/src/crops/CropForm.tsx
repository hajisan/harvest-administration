import { useState, type FormEvent } from 'react'
import { ContainerIcon } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import { cropLabel } from './cropText'
import type { Category, Crop, CropInput, CropsFailure, CropsResult, PlantFamily } from './cropsApi'
import { cropFailureText } from './failureText'
import { FIRST_WEEK, LAST_WEEK, parseWeeks } from '../weeks/weeks'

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
  const idPrefix = crop ? `crop-${crop.id}` : 'new-crop'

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

  return (
    <form onSubmit={handleSubmit} className="form panel" aria-label={title} noValidate>
      <h3>{title}</h3>
      <div className="field-row">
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
        <label className="field">
          <span>Sort (valgfri)</span>
          <input
            name="variety"
            autoComplete="off"
            maxLength={MAX_VARIETY_LENGTH}
            aria-invalid={failure === 'name-taken'}
            value={variety}
            onChange={(event) => setVariety(event.target.value)}
          />
        </label>
      </div>
      <div className="field-row">
        <label className="field">
          <span>Kategori</span>
          <select
            name="categoryId"
            required
            aria-invalid={failure === 'category-missing'}
            value={categoryId}
            onChange={(event) => setCategoryId(event.target.value)}
          >
            <option value="">Vælg kategori</option>
            {categories.map((category) => (
              <option key={category.id} value={category.id}>
                {category.name}
              </option>
            ))}
          </select>
        </label>
        <label className="field">
          <span>Plantefamilie (valgfri)</span>
          <select
            name="plantFamilyId"
            value={plantFamilyId}
            onChange={(event) => setPlantFamilyId(event.target.value)}
          >
            <option value="">Ingen plantefamilie</option>
            {plantFamilies.map((family) => (
              <option key={family.id} value={family.id}>
                {family.name}
              </option>
            ))}
          </select>
        </label>
      </div>
      <fieldset className="choices week-range" aria-describedby={`${idPrefix}-weeks-hint`}>
        <legend>Forventet sæson (valgfri)</legend>
        <label className="field">
          <span>Fra uge</span>
          <input
            name="expectedFromWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={failure === 'weeks-pair' || failure === 'weeks-range'}
            value={fromWeek}
            onChange={(event) => setFromWeek(event.target.value)}
          />
        </label>
        <label className="field">
          <span>Til uge</span>
          <input
            name="expectedToWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={failure === 'weeks-pair' || failure === 'weeks-range'}
            value={toWeek}
            onChange={(event) => setToWeek(event.target.value)}
          />
        </label>
        <small id={`${idPrefix}-weeks-hint`}>
          Ugenumre. Til uge må være lavere end fra uge, hvis sæsonen går hen over nytår.
        </small>
      </fieldset>
      <fieldset className="choices">
        <legend>Beholdere</legend>
        {containers.length === 0 && <p>Der er ingen beholdere endnu.</p>}
        {containers.map((container) => (
          <label key={container.id} className="choice">
            <input
              type="checkbox"
              name="containerIds"
              value={container.id}
              checked={containerIds.includes(container.id)}
              onChange={(event) => toggleContainer(container.id, event.target.checked)}
            />
            {/* The container's name labels the box; the icon would repeat it. */}
            <span aria-hidden="true">
              <ContainerIcon icon={container.icon} />
            </span>
            <span>{container.name}</span>
          </label>
        ))}
        <small className="choices-hint">
          Kun de valgte beholdere kan vælges for afgrøden i høstlisten og bestillinger.
        </small>
      </fieldset>
      {failure && (
        <p role="alert" className="alert">
          {isFormProblem(failure) ? problemText[failure] : cropFailureText[failure]}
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

function isFormProblem(failure: CropsFailure | FormProblem): failure is FormProblem {
  return failure in problemText
}
