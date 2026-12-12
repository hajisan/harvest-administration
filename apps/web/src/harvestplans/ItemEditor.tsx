import { useState, type FormEvent } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { Button } from '../ui/Button'
import { ContainerPicker } from '../ui/ContainerPicker'
import { Field } from '../ui/Field'
import { StatusPicker } from '../ui/StatusPicker'
import { Stepper } from '../ui/Stepper'
import { weekLabel } from '../weeks/dateText'
import type { HarvestPlanItem, HarvestPlanItemInput } from './harvestPlansApi'
import { containerInText, quantityLabel, statusLook, statusOrder } from './planText'

/** At most as long as the API allows (US-HL-02). */
const MAX_NOTE_LENGTH = 500

const statusOptions = statusOrder.map((status) => ({ value: status, ...statusLook[status] }))

/** How soon a change is sent: a tap on a tile at once, the stepper after a short pause. */
export type SaveTiming = 'now' | 'soon'

interface Props {
  crop: Crop
  containers: ReadonlyMap<string, Container>
  week: number
  /** The week before, for "Uge 49: 5 × kasse" under the quantity's label. */
  previousWeek: number
  /** The crop on last week's plan, `null` when it was not on it, `undefined` while not known. */
  lastWeek: HarvestPlanItem | null | undefined
  value: HarvestPlanItemInput
  onChange(next: HarvestPlanItemInput, timing: SaveTiming): void
}

/**
 * The middle column of Høstliste for one crop (the screen template in the design system): status as
 * five tiles, the crop's containers, the note to the kitchens behind a closed button, and the
 * number of containers fixed at the bottom. Only the crop's own containers can be chosen (AC4), and
 * the item's current container, if it has since been unlinked from the crop.
 */
export function ItemEditor({
  crop,
  containers,
  week,
  previousWeek,
  lastWeek,
  value,
  onChange,
}: Props) {
  const choices = [...containers.values()].filter(
    (container) => crop.containerIds.includes(container.id) || container.id === value.containerId,
  )
  const chosen = value.containerId ? containers.get(value.containerId) : undefined

  function chooseContainer(id: string) {
    onChange({ ...value, containerId: id, containerCount: value.containerCount ?? 1 }, 'now')
  }

  return (
    <>
      <StatusPicker
        label={`Status i uge ${week}`}
        options={statusOptions}
        value={value.status}
        onChange={(status) => onChange({ ...value, status }, 'now')}
      />
      {choices.length === 0 ? (
        <p className="app-plan-hint">
          Afgrøden har ingen beholdere. En administrator knytter dem til under Indstillinger,
          Afgrøder.
        </p>
      ) : (
        <ContainerPicker
          label="Beholder"
          choices={choices.map((container) => ({
            id: container.id,
            name: container.name,
            sub: `Tara ${container.tareGrams.toLocaleString('da-DK')} g`,
            drawing: <ContainerDrawing icon={container.icon} />,
          }))}
          value={value.containerId}
          onChange={chooseContainer}
        />
      )}
      <NoteToKitchens note={value.note} onSave={(note) => onChange({ ...value, note }, 'now')} />
      {chosen && value.containerCount !== undefined && (
        <Stepper
          label={`Antal × ${containerInText(chosen)}`}
          last={lastWeekText(previousWeek, lastWeek, containers)}
          value={value.containerCount}
          onChange={(containerCount) => onChange({ ...value, containerCount }, 'soon')}
        />
      )}
    </>
  )
}

/** "Uge 49: 5 × kasse", "Uge 49: –" when the crop had no quantity or was not on the plan. */
function lastWeekText(
  previousWeek: number,
  lastWeek: HarvestPlanItem | null | undefined,
  containers: ReadonlyMap<string, Container>,
): string | undefined {
  if (lastWeek === undefined) return undefined
  return `${weekLabel(previousWeek)}: ${lastWeek ? quantityLabel(lastWeek, containers) : '–'}`
}

interface NoteProps {
  note: string | undefined
  onSave(note: string | undefined): void
}

/** The note to the kitchens as a closed button that opens a field with "Gem note" (AC6). */
function NoteToKitchens({ note, onSave }: NoteProps) {
  const [draft, setDraft] = useState<string | null>(null)

  if (draft === null) {
    return note ? (
      <div className="app-plan-note">
        <span className="label">Note til køkkenet</span>
        <p>{note}</p>
        <Button onClick={() => setDraft(note)}>Ret note</Button>
      </div>
    ) : (
      <Button className="app-plan-note-add" onClick={() => setDraft('')}>
        Tilføj note til køkkenet
      </Button>
    )
  }

  function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const trimmed = draft?.trim()
    onSave(trimmed ? trimmed : undefined)
    setDraft(null)
  }

  return (
    <form className="app-plan-note" onSubmit={save}>
      <Field
        label="Note til køkkenet"
        value={draft}
        maxLength={MAX_NOTE_LENGTH}
        autoComplete="off"
        autoFocus
        onChange={(event) => setDraft(event.target.value)}
      />
      <span className="app-actions">
        <Button type="submit" variant="primary">
          Gem note
        </Button>
        <Button onClick={() => setDraft(null)}>Annuller</Button>
      </span>
    </form>
  )
}
