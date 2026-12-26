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
import type { HarvestPlanItem, HarvestPlanItemChange } from './harvestPlansApi'
import { containerInText, quantityLabel, statusOptions } from './planText'

/** At most as long as the API allows (US-HL-02). */
const MAX_NOTE_LENGTH = 500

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
  /** The crop as the gardener sees it, with the changes that are not saved yet. */
  value: HarvestPlanItem
  /** Called with only what the gardener changed (#175). */
  onChange(change: HarvestPlanItemChange, timing: SaveTiming): void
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
    onChange({ containerId: id, containerCount: value.containerCount ?? 1 }, 'now')
  }

  return (
    <>
      <StatusPicker
        label={`Status i uge ${week}`}
        options={statusOptions}
        value={value.status}
        onChange={(status) => onChange({ status }, 'now')}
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
      <NoteToKitchens note={value.note} onSave={(note) => onChange({ note }, 'now')} />
      {chosen && value.containerCount !== undefined && (
        <Stepper
          label={`Antal × ${containerInText(chosen)}`}
          last={lastWeekText(previousWeek, lastWeek, containers)}
          value={value.containerCount}
          onChange={(containerCount) =>
            onChange({ containerCount, containerId: chosen.id }, 'soon')
          }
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
  /** An empty note removes it. */
  onSave(note: string): void
}

/** What is typed, and the note as it was when the field was opened. */
interface NoteDraft {
  opened: string
  text: string
}

/** The note to the kitchens as a closed button that opens a field with "Gem note" (AC6). */
function NoteToKitchens({ note, onSave }: NoteProps) {
  const [draft, setDraft] = useState<NoteDraft | null>(null)

  if (draft === null) {
    return note ? (
      <div className="app-plan-note">
        <span className="label">Note til køkkenet</span>
        <p>{note}</p>
        <Button onClick={() => setDraft({ opened: note, text: note })}>Ret note</Button>
      </div>
    ) : (
      <Button className="app-plan-note-add" onClick={() => setDraft({ opened: '', text: '' })}>
        Tilføj note til køkkenet
      </Button>
    )
  }

  function save(event: FormEvent<HTMLFormElement>, { opened, text }: NoteDraft) {
    event.preventDefault()
    const trimmed = text.trim()
    // Compared with the note that was opened, not the newest: another gardener may have changed it
    // meanwhile, and a note that was not edited here must not overwrite theirs (#175).
    if (trimmed !== opened) onSave(trimmed)
    setDraft(null)
  }

  return (
    <form className="app-plan-note" onSubmit={(event) => save(event, draft)}>
      <Field
        label="Note til køkkenet"
        value={draft.text}
        maxLength={MAX_NOTE_LENGTH}
        autoComplete="off"
        autoFocus
        onChange={(event) => setDraft({ ...draft, text: event.target.value })}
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
