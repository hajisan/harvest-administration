import { CircleX, Trash2, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import { customerLetter } from '../customers/customerText'
import type { WeighingDraft } from '../offline/DraftsContext'
import type { ToWeighLine } from '../todaysharvest/todaysHarvestApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ContainerPicker, type ContainerChoice } from '../ui/ContainerPicker'
import { CustomerTag } from '../ui/CustomerTag'
import { IconButton } from '../ui/IconButton'
import { LineHeader } from '../ui/LineHeader'
import { SelectButton } from '../ui/SelectButton'
import { Sheet } from '../ui/Sheet'
import { Stepper } from '../ui/Stepper'
import { WeighingPad } from '../ui/WeighingPad'
import { timeLabel } from '../weeks/dateText'
import {
  containersLeft,
  containersText,
  gramsLabel,
  gramsNumber,
  MAX_CONTAINER_COUNT,
  netGrams,
  netNotAboveZeroText,
  orderedCountText,
  stillOfflineText,
  tareGrams,
  tareLabel,
  typeDigit,
} from './weighingText'
import type { HistoryRow } from './correctionText'
import { CustomerChoice } from './CustomerChoice'
import { newEntryKey } from './entryKey'
import { MissingPriceBadge } from './MissingPriceBadge'
import { WeighingTime } from './WeighingTime'
import type { Weighing } from './weighingsApi'

/** What the gardener puts on the scale: the containers, if any, and the gross weight. */
export interface ScaleInput {
  containerId?: string
  containerCount?: number
  grossGrams: number
}

/**
 * A new weighing: what is on the scale, and the key the line made for the entry. Saving the entry
 * again sends the same key, so the server saves it once (US-OF-01 AC2).
 */
export interface NewWeighingInput extends ScaleInput {
  idempotencyKey: string
}

/** A correction: what is on the scale, and the crop and customer it is for (US-VE-02 AC1). */
export interface CorrectionInput extends ScaleInput {
  cropId: string
  customerId: string
}

/** A weighing on an order line, as «Vejet tidligere i dag» lists it. */
export type EarlierWeighing = ToWeighLine['weighings'][number]

/** A saved weighing opened from «Vejet i dag» to be corrected or deleted (US-VE-02). */
export interface Correcting {
  weighing: Weighing
  /** The crops and customers that can be chosen, when the weighing's are not fixed. */
  crops: readonly Crop[]
  customers: readonly Customer[]
  /** The weighing's history, or null while it is read. */
  history: HistoryRow[] | null
  onSave(input: CorrectionInput): Promise<SaveFailure | null>
  onDelete(): void
  /** The weighing is still on the device (US-OF-02). */
  waiting?: Waiting
}

/** What is different about a weighing that is not on the server yet, or whose change is not. */
export interface Waiting {
  /** Why it was rejected, as «Skal rettes» says it. */
  problem?: string
  /** Replaces «Gem ændring», e.g. «Send igen» when nothing is wrong with the figures. */
  saveText?: string
  /** «Gem som vejning uden bestilling», when the order line is gone or closed. */
  onWithoutOrder?(): void
  /** Takes a refused change off the device, in place of «Slet vejning». */
  onDiscard?(): void
}

/** Why the server did not save the weighing, as the line shows it over the save button. */
export interface SaveFailure {
  text: string
  offline: boolean
}

interface Props {
  crop: Crop
  customer: Customer
  containers: readonly Container[]
  /** The harvested order line being weighed, or none for a weighing without an order. */
  order?: ToWeighLine
  isPhone: boolean
  /**
   * The weighing is on its way to the server. Until there is an answer the save button says so, and
   * nothing on the line can be changed, sent again or closed.
   */
  saving: boolean
  /** Whether a crop has no price for a customer today. Only shown: the server decides on save. */
  missesPrice(cropId: string, customerId: string): boolean
  /**
   * Sends the weighing. Resolves to why it was not saved, or null when it was saved or the page
   * handled the answer itself. Not used while correcting.
   */
  onSave?(input: NewWeighingInput): Promise<SaveFailure | null>
  onClose(): void
  /** «Afslut linjen» on a partly weighed line (US-VE-04). */
  onCloseLine?(): void
  /** The delete button on each row of «Vejet tidligere i dag» (WeighingHistory, US-VE-02). */
  onDeleteEarlier?(weighing: EarlierWeighing): void
  /** A saved weighing to correct instead of a new one to weigh (US-VE-02). */
  correcting?: Correcting
  /** What was typed here before and not saved (US-OF-02). */
  draft?: WeighingDraft
  /** Keeps what is typed when the line is closed. The page forgets it once it is saved. */
  onDraft(draft: WeighingDraft): void
  /** The weighings on the order line that are only on the device. */
  waitingIds?: ReadonlySet<string>
}

/** The choice in the container picker that subtracts no tare (US-VE-01 AC2). */
const NO_CONTAINER = 'none'

/**
 * Why the weighing was not sent, or why the server did not save it. `attempt` counts the failed
 * saves in a row, so a second one without a connection says so and flashes (US-OF-01).
 */
type Problem = 'no-weight' | 'net-not-above-zero' | (SaveFailure & { attempt: number })

/**
 * The line being weighed (the weighing flow in the design system): the container and how many are
 * on the scale, and the gross weight typed on the keypad. The net weight is worked out at once. A
 * line from today's harvest starts in the ordered container with what is left of the order, and
 * shows what is already weighed on it (US-VE-04). On an iPad the line fills the middle and right
 * columns, on a phone it opens as a sheet from the bottom (WeighingSheet).
 *
 * A weighing from «Vejet i dag» opens the same way to be corrected (WeighingSheet: «En vejet vare
 * åbner til rettelse»): crop, customer, container, number and weight start as saved and can be
 * changed, with «Gem ændring», «Slet vejning» and its history (US-VE-02). The crop and the customer
 * of a weighing on an order line or from the spreadsheet are shown, not chosen.
 */
export function WeighingLine({
  crop,
  customer,
  containers,
  order,
  isPhone,
  saving,
  missesPrice,
  onSave,
  onClose,
  onCloseLine,
  onDeleteEarlier,
  correcting,
  draft,
  onDraft,
  waitingIds,
}: Props) {
  const saved = correcting?.weighing
  // The draft has one key per entry: kept while the entry is saved again, new once it is saved
  // (US-OF-01 AC2).
  const [values, setValues] = useState<WeighingDraft>(
    () =>
      draft ?? {
        containerId: saved
          ? (saved.containerId ?? NO_CONTAINER)
          : order
            ? order.containerId
            : firstContainer(crop, containers),
        count: saved ? Math.max(saved.containerCount, 1) : order ? containersLeft(order) : 1,
        digits: saved ? String(saved.grossGrams) : '',
        cropId: crop.id,
        customerId: customer.id,
        idempotencyKey: newEntryKey(),
      },
  )
  const { containerId, count, digits, cropId, customerId, idempotencyKey } = values
  const [problem, setProblem] = useState<Problem | null>(null)

  const cropChoices = withCurrent(correcting?.crops ?? [], crop)
  const customerChoices = withCurrent(correcting?.customers ?? [], customer)
  const shownCrop = cropChoices.find((each) => each.id === cropId) ?? crop
  const shownCustomer = customerChoices.find((each) => each.id === customerId) ?? customer
  const chosenContainer = containers.find((candidate) => candidate.id === containerId) ?? null
  // Keeping the container keeps the tare the weighing was weighed with (US-VE-01 AC10).
  const container =
    chosenContainer && saved && chosenContainer.id === saved.containerId
      ? { ...chosenContainer, tareGrams: saved.tareGramsEach }
      : chosenContainer
  const tare = { container, count }
  const net = netGrams(digits, tare)
  const byId = new Map(containers.map((candidate) => [candidate.id, candidate]))

  // A correction keeps the price the weighing has, unless its crop or customer changes (BR-04).
  const keepsPrice = saved && cropId === saved.cropId && customerId === saved.customerId
  const priceMissing = keepsPrice
    ? saved.priceStatus === 'MISSING'
    : missesPrice(cropId, customerId)

  function change(part: Partial<WeighingDraft>) {
    if (saving) return
    const next = { ...values, ...part }
    setValues(next)
    setProblem(null)
    onDraft(next)
  }

  async function save() {
    if (saving) return
    if (net === null) return setProblem('no-weight')
    if (net <= 0) return setProblem('net-not-above-zero')
    const input: ScaleInput = {
      ...(container ? { containerId: container.id, containerCount: count } : {}),
      grossGrams: Number(digits),
    }
    const failure = correcting
      ? await correcting.onSave({ ...input, cropId, customerId })
      : await onSave?.({ ...input, idempotencyKey })
    if (!failure) {
      setValues((entry) => ({ ...entry, idempotencyKey: newEntryKey() }))
      return
    }
    setProblem((previous) => ({
      ...failure,
      attempt:
        isSaveFailure(previous) && previous.offline === failure.offline ? previous.attempt + 1 : 1,
    }))
  }

  const context = saved
    ? `Til ${shownCustomer.name}, vejet ${timeLabel(saved.registeredAt)}${correcting?.waiting && !correcting.waiting.problem ? ', venter' : ''}`
    : order
      ? `Til ${customer.name}, bestilt ${containersText(order.containerCount, order.containerId, byId)}`
      : `Til ${customer.name}, uden bestilling`
  const header = (
    <LineHeader
      title={cropLabel(shownCrop)}
      context={context}
      letter={customerLetter(shownCustomer.name)}
      colour={shownCustomer.tagColour}
    />
  )
  const choices = correcting && !correcting.weighing.cropAndCustomerFixed && (
    <div className="app-weigh-correct-choices">
      <SelectButton
        label="Afgrøde"
        value={cropId}
        options={cropChoices.map((each) => ({ value: each.id, label: cropLabel(each) }))}
        onChange={(value) => change({ cropId: value })}
      />
      <CustomerChoice
        customers={customerChoices}
        value={customerId}
        onChange={(value) => change({ customerId: value })}
      />
    </div>
  )
  const waiting = correcting?.waiting
  const rejected = waiting?.problem && (
    <>
      <Banner tone="danger" icon={CircleX}>
        {waiting.problem}
      </Banner>
      {waiting.onWithoutOrder && (
        <Button onClick={waiting.onWithoutOrder}>Gem som vejning uden bestilling</Button>
      )}
    </>
  )
  const picker = (
    <ContainerPicker
      label="Beholder"
      layout={isPhone ? 'row' : 'cards'}
      choices={containerChoices(containers, order?.containerId)}
      value={containerId}
      onChange={(value) => change({ containerId: value })}
    />
  )
  const stepper = container && (
    <Stepper
      label="Antal på vægten"
      last={order ? orderedCountText(order) : undefined}
      value={count}
      max={MAX_CONTAINER_COUNT}
      onChange={(value) => change({ count: value })}
    />
  )
  const earlier = order && order.weighings.length > 0 && (
    <>
      <div className="hv-history">
        <span className="hv-history-title">Vejet tidligere i dag</span>
        {order.weighings.map((weighing) => (
          <div key={weighing.id} className="hv-history-row">
            <WeighingTime at={weighing.registeredAt} waiting={waitingIds?.has(weighing.id)} />
            <span>{containersText(weighing.containerCount, weighing.containerId, byId)}</span>
            <b className="hv-num">{gramsLabel(weighing.netGrams)}</b>
            {onDeleteEarlier && (
              <IconButton
                icon={Trash2}
                quiet
                className="app-history-delete"
                aria-label={`Slet vejningen kl. ${timeLabel(weighing.registeredAt)}`}
                onClick={() => onDeleteEarlier(weighing)}
              />
            )}
          </div>
        ))}
      </div>
      {onCloseLine && (
        <Button className="app-weigh-close-line" onClick={onCloseLine}>
          Afslut linjen
        </Button>
      )}
    </>
  )
  const history = correcting && (
    <>
      {correcting.history && (
        <div className="hv-history" role="group" aria-label="Historik">
          <span className="hv-history-title">Historik</span>
          {correcting.history.map((row) => (
            <div key={row.key} className="hv-history-row">
              <time dateTime={row.at}>{row.time}</time>
              <span>{row.text}</span>
            </div>
          ))}
        </div>
      )}
      {waiting?.onDiscard ? (
        <Button className="app-weigh-delete" onClick={waiting.onDiscard}>
          Behold vejningen, som den er gemt
        </Button>
      ) : (
        <Button
          variant="danger"
          icon={Trash2}
          className="app-weigh-delete"
          onClick={correcting.onDelete}
        >
          Slet vejning
        </Button>
      )}
    </>
  )
  const pad = (
    <WeighingPad
      digits={digits}
      onDigitsChange={(value) => change({ digits: value })}
      typeDigit={typeDigit}
      grossText={digits === '' ? '' : gramsNumber(Number(digits))}
      tareLabel={tareLabel(tare)}
      tareText={`− ${gramsLabel(tareGrams(tare))}`}
      netText={net === null ? null : gramsLabel(net)}
      message={
        <>
          {priceMissing && <MissingPriceBadge />}
          <Message problem={problem} netNotAboveZero={net !== null && net <= 0} />
        </>
      }
      customer={<CustomerTag customer={customer} />}
      saveText={correcting ? (waiting?.saveText ?? 'Gem ændring') : undefined}
      saving={saving}
      onSave={save}
    />
  )

  if (isPhone) {
    return (
      <Sheet
        title={cropLabel(shownCrop)}
        head={header}
        className="app-weighing-sheet"
        locked={saving}
        onClose={onClose}
      >
        <div className="app-weighing-sheet-part" inert={saving}>
          {rejected}
          {earlier}
          {choices}
          {picker}
          {stepper}
        </div>
        {pad}
        {history && (
          <div className="app-weighing-sheet-part" inert={saving}>
            {history}
          </div>
        )}
      </Sheet>
    )
  }
  return (
    <>
      <section className="app-weigh-line" aria-label={cropLabel(shownCrop)} inert={saving}>
        {header}
        {rejected}
        {earlier}
        {choices}
        <div className="app-weigh-choices">{picker}</div>
        {stepper}
        {history}
      </section>
      <section className="app-weigh-input" aria-label="Vægt">
        {pad}
      </section>
    </>
  )
}

/** The choices, with the weighing's own crop or customer added when it can no longer be chosen. */
function withCurrent<T extends { id: string }>(choices: readonly T[], current: T): readonly T[] {
  return choices.some((each) => each.id === current.id) ? choices : [current, ...choices]
}

/** The containers as cards, the ordered one first with «Bestilt» (ContainerPicker in the design system). */
function containerChoices(
  containers: readonly Container[],
  orderedId: string | undefined,
): ContainerChoice[] {
  const choice = (container: Container): ContainerChoice => ({
    id: container.id,
    name: container.name,
    sub: `Tara ${gramsLabel(container.tareGrams)}`,
    drawing: <ContainerDrawing icon={container.icon} />,
    ...(container.id === orderedId ? { mark: 'Bestilt' } : {}),
  })
  const ordered = containers.filter((container) => container.id === orderedId)
  const others = containers.filter((container) => container.id !== orderedId)
  const none: ContainerChoice = {
    id: NO_CONTAINER,
    name: 'Ingen beholder',
    sub: `Tara ${gramsLabel(0)}`,
  }
  return orderedId
    ? [...ordered.map(choice), ...others.map(choice), none]
    : [none, ...others.map(choice)]
}

/**
 * What is said over the save button, only when there is something to say (WeighingPad in the
 * design system). A net weight of 0 g or less is a warning while typing and stops the save (AC3).
 */
function Message({
  problem,
  netNotAboveZero,
}: {
  problem: Problem | null
  netNotAboveZero: boolean
}) {
  if (problem === 'no-weight') return <p className="hv-hint">Tast bruttovægten først</p>
  if (problem === 'net-not-above-zero') {
    return (
      <Banner tone="danger" icon={CircleX}>
        Vejningen er ikke gemt. {netNotAboveZeroText}
      </Banner>
    )
  }
  if (problem) {
    const again = problem.offline && problem.attempt > 1
    return (
      // A new key starts the flash again on every attempt that fails without a connection.
      <FailureBanner key={problem.attempt} offline={problem.offline} flash={again}>
        {again ? stillOfflineText : problem.text}
      </FailureBanner>
    )
  }
  if (netNotAboveZero) {
    return (
      <Banner tone="warn" icon={TriangleAlert}>
        {netNotAboveZeroText}
      </Banner>
    )
  }
  return null
}

function isSaveFailure(problem: Problem | null): problem is SaveFailure & { attempt: number } {
  return typeof problem === 'object' && problem !== null
}

/** The crop's first container, if it has one, else no container. */
function firstContainer(crop: Crop, containers: readonly Container[]): string {
  const linked = containers.find((container) => crop.containerIds.includes(container.id))
  return linked?.id ?? NO_CONTAINER
}
