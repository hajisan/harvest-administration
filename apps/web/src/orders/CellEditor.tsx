import { MessageSquareText, Plus, TriangleAlert, Trash2 } from 'lucide-react'
import { useRef, useState } from 'react'
import type { Container } from '../containers/containersApi'
import { containerInText } from '../harvestplans/planText'
import { priceLabel } from '../prices/priceText'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { SelectButton } from '../ui/SelectButton'
import { Sheet } from '../ui/Sheet'
import { Stepper } from '../ui/Stepper'
import { dayLabel, weekdayName } from '../weeks/dateText'
import type { Day } from '../weeks/weeks'
import { saveFailureText, stillOfflineText } from './failureText'
import { isBelowZero, leftAfter } from './leftToOrder'
import { leftInPanel, priceOnDay, quantityText } from './orderText'
import type { OrderCrop, OrderLine, OrdersApi, OrdersFailure } from './ordersApi'

interface Props {
  crop: OrderCrop
  cropName: string
  /** The containers that can be chosen for the crop (AC4). */
  cropContainerIds: readonly string[]
  /** The day as an ISO date. */
  day: string
  /** Today, so a date in another year is written with its year. */
  current: Day
  /** The kitchen's own saved lines in the cell. The other kitchen's are never edited here. */
  ownLines: readonly OrderLine[]
  containers: ReadonlyMap<string, Container>
  api: OrdersApi
  onSaved(row: OrderCrop): void
  /** A failure the page must act on: the session ended, or the week must be read again. */
  onFailed(reason: OrdersFailure): void
  onClose(): void
}

/** One line while it is edited. `key` tells new lines apart before they have an id. */
interface Draft {
  key: string
  id?: string
  containerId: string
  count: number
  note: string
  noteOpen: boolean
}

interface Failure {
  reason: OrdersFailure
  /** A second attempt without a connection says "Stadig ingen forbindelse." */
  again: boolean
}

let nextKey = 0

function newDraft(containerId: string): Draft {
  nextKey += 1
  return { key: `new-${nextKey}`, containerId, count: 1, note: '', noteOpen: false }
}

function draftOf(line: OrderLine): Draft {
  return {
    key: line.id,
    id: line.id,
    containerId: line.containerId,
    count: line.containerCount,
    note: line.note ?? '',
    noteOpen: Boolean(line.note),
  }
}

/**
 * The kitchen's order for one crop on one day (US-BE-01 AC2, AC3, AC4, AC8 and AC11), in a Sheet:
 * centred on an iPad, from the bottom on a phone. Each line is a container, a number and a note, and
 * the cell can have several. Saving sends all of the kitchen's lines in the cell at once. A crop
 * that can no longer be ordered (Pause, Slut) only lets the kitchen cancel its lines.
 */
export function CellEditor({
  crop,
  cropName,
  cropContainerIds,
  day,
  current,
  ownLines,
  containers,
  api,
  onSaved,
  onFailed,
  onClose,
}: Props) {
  const firstContainer = crop.planContainerId ?? cropContainerIds[0]
  const canAdd = crop.orderable && firstContainer !== undefined
  // A new order starts with one line in the plan's container, so one tap orders 1 of it.
  const [drafts, setDrafts] = useState<Draft[]>(() =>
    ownLines.length > 0 || !canAdd ? ownLines.map(draftOf) : [newDraft(firstContainer)],
  )
  const [failure, setFailure] = useState<Failure | null>(null)
  const saving = useRef(false)
  const [busy, setBusy] = useState(false)

  const choosable = (current?: string) => {
    // A line keeps its container, also if it has since been unlinked from the crop.
    const ids =
      current && !cropContainerIds.includes(current)
        ? [current, ...cropContainerIds]
        : cropContainerIds
    return ids.flatMap((id) => {
      const container = containers.get(id)
      return container ? [{ value: id, label: container.name }] : []
    })
  }
  const left = leftAfter(
    crop,
    ownLines,
    drafts.map((draft) => ({ containerCount: draft.count, containerId: draft.containerId })),
    containers,
  )
  const leftText = leftInPanel(crop, left)
  const over = left !== undefined && isBelowZero(left)

  function change(key: string, patch: Partial<Draft>) {
    setDrafts((current) =>
      current.map((draft) => (draft.key === key ? { ...draft, ...patch } : draft)),
    )
  }

  function addLine() {
    if (firstContainer) setDrafts((current) => [...current, newDraft(firstContainer)])
  }

  async function save() {
    // The button stays active (the design system avoids disabled buttons), so a second tap waits.
    if (saving.current) return
    saving.current = true
    setBusy(true)
    const result = await api.saveCell(
      crop.itemId,
      day,
      drafts.map((draft) => ({
        id: draft.id,
        containerCount: draft.count,
        containerId: draft.containerId,
        note: draft.note.trim() || undefined,
      })),
    )
    saving.current = false
    setBusy(false)
    if (result.ok) {
      onSaved(result.value)
      return
    }
    setFailure((previous) => ({
      reason: result.reason,
      again: result.reason === 'unavailable' && previous?.reason === 'unavailable',
    }))
    onFailed(result.reason)
  }

  const isNew = ownLines.length === 0
  const price = priceOnDay(crop, day)
  const subline = [dayLabel(day, current), price !== undefined ? priceLabel(price) : null]
    .filter(Boolean)
    .join(', ')

  return (
    <Sheet
      title={cropName}
      className="app-order-sheet"
      head={
        <div className="app-order-sheet-head">
          <h2>{cropName}</h2>
          <span className="app-order-sheet-sub">{subline}</span>
          {leftText && (
            <span className={`app-order-left${leftText.over ? ' app-order-left-over' : ''}`}>
              {leftText.text}
            </span>
          )}
        </div>
      }
      onClose={onClose}
    >
      <ul className="app-order-lines" aria-label="Jeres linjer">
        {drafts.map((draft) => {
          const container = containers.get(draft.containerId)
          return (
            <li key={draft.key} className="app-order-line">
              <div className="app-order-line-row">
                {crop.orderable ? (
                  <>
                    <SelectButton
                      label="Beholder"
                      labelHidden
                      value={draft.containerId}
                      options={choosable(draft.id ? draft.containerId : undefined)}
                      onChange={(containerId) => change(draft.key, { containerId })}
                    />
                    <Stepper
                      label={`Antal × ${container ? containerInText(container) : 'beholder'}`}
                      labelHidden
                      value={draft.count}
                      onChange={(count) => change(draft.key, { count })}
                    />
                    <IconButton
                      quiet
                      icon={MessageSquareText}
                      aria-label="Note"
                      aria-pressed={draft.noteOpen}
                      className={over && !draft.note.trim() ? 'app-order-note-warn' : undefined}
                      onClick={() => change(draft.key, { noteOpen: !draft.noteOpen })}
                    />
                  </>
                ) : (
                  <span className="app-order-line-text">
                    {quantityText(
                      { containerCount: draft.count, containerId: draft.containerId },
                      containers,
                    )}
                  </span>
                )}
                <IconButton
                  quiet
                  icon={Trash2}
                  aria-label={`Fjern ${quantityText(
                    { containerCount: draft.count, containerId: draft.containerId },
                    containers,
                  )}`}
                  onClick={() =>
                    setDrafts((current) =>
                      current.filter((candidate) => candidate.key !== draft.key),
                    )
                  }
                />
              </div>
              {crop.orderable && draft.noteOpen && (
                <Field
                  label="Note til gartnerne"
                  value={draft.note}
                  maxLength={500}
                  placeholder={over ? 'Note om aftalen' : undefined}
                  onChange={(event) => change(draft.key, { note: event.target.value })}
                />
              )}
              {!crop.orderable && draft.note && <p className="app-order-line-note">{draft.note}</p>}
            </li>
          )
        })}
      </ul>
      {!crop.orderable && (
        <p className="app-order-hint">
          Afgrøden kan ikke bestilles i denne uge. I kan stadig fjerne jeres linjer.
        </p>
      )}
      {over && crop.orderable && (
        <p className="app-order-over">
          <Icon icon={TriangleAlert} />
          Over planen. Skriv en note om aftalen.
        </p>
      )}
      {failure && (
        <FailureBanner offline={failure.reason === 'unavailable'}>
          {failure.again ? (
            stillOfflineText
          ) : (
            <>
              <b>{saveFailureText[failure.reason].lead}</b> {saveFailureText[failure.reason].rest}
            </>
          )}
        </FailureBanner>
      )}
      <div className="hv-sheet-actions app-order-actions">
        {canAdd && (
          <Button icon={Plus} className="hv-btn-ghost" onClick={addLine}>
            Tilføj beholder
          </Button>
        )}
        <Button variant="primary" large aria-busy={busy || undefined} onClick={save}>
          {isNew ? `Tilføj til ${weekdayName(day)}` : 'Gem'}
        </Button>
      </div>
    </Sheet>
  )
}
