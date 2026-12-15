import { CircleX, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import { customerLetter } from '../customers/customerText'
import type { ToWeighLine } from '../todaysharvest/todaysHarvestApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { ContainerPicker, type ContainerChoice } from '../ui/ContainerPicker'
import { CustomerTag } from '../ui/CustomerTag'
import { LineHeader } from '../ui/LineHeader'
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
  tareGrams,
  tareLabel,
  typeDigit,
} from './weighingText'

/** What the gardener puts on the scale: the containers, if any, and the gross weight. */
export interface ScaleInput {
  containerId?: string
  containerCount?: number
  grossGrams: number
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
   * Sends the weighing. Resolves to why it was not saved, or null when it was saved or the page
   * handled the answer itself.
   */
  onSave(input: ScaleInput): Promise<SaveFailure | null>
  onClose(): void
  /** «Afslut linjen» on a partly weighed line (US-VE-04). */
  onCloseLine?(): void
}

/** The choice in the container picker that subtracts no tare (US-VE-01 AC2). */
const NO_CONTAINER = 'none'

/** Why the weighing was not sent, or why the server did not save it. */
type Problem = 'no-weight' | 'net-not-above-zero' | SaveFailure

/**
 * The line being weighed (the weighing flow in the design system): the container and how many are
 * on the scale, and the gross weight typed on the keypad. The net weight is worked out at once. A
 * line from today's harvest starts in the ordered container with what is left of the order, and
 * shows what is already weighed on it (US-VE-04). On an iPad the line fills the middle and right
 * columns, on a phone it opens as a sheet from the bottom (WeighingSheet).
 */
export function WeighingLine({
  crop,
  customer,
  containers,
  order,
  isPhone,
  onSave,
  onClose,
  onCloseLine,
}: Props) {
  const [containerId, setContainerId] = useState(() =>
    order ? order.containerId : firstContainer(crop, containers),
  )
  const [count, setCount] = useState(() => (order ? containersLeft(order) : 1))
  const [digits, setDigits] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saving, setSaving] = useState(false)

  const container = containers.find((candidate) => candidate.id === containerId) ?? null
  const tare = { container, count }
  const net = netGrams(digits, tare)
  const byId = new Map(containers.map((candidate) => [candidate.id, candidate]))

  function changed<T>(set: (value: T) => void) {
    return (value: T) => {
      set(value)
      setProblem(null)
    }
  }

  async function save() {
    if (saving) return
    if (net === null) return setProblem('no-weight')
    if (net <= 0) return setProblem('net-not-above-zero')
    setSaving(true)
    const failure = await onSave({
      ...(container ? { containerId: container.id, containerCount: count } : {}),
      grossGrams: Number(digits),
    })
    setSaving(false)
    if (failure) setProblem(failure)
  }

  const context = order
    ? `Til ${customer.name}, bestilt ${containersText(order.containerCount, order.containerId, byId)}`
    : `Til ${customer.name}, uden bestilling`
  const header = (
    <LineHeader
      title={cropLabel(crop)}
      context={context}
      letter={customerLetter(customer.name)}
      colour={customer.tagColour}
    />
  )
  const picker = (
    <ContainerPicker
      label="Beholder"
      layout={isPhone ? 'row' : 'cards'}
      choices={containerChoices(containers, order?.containerId)}
      value={containerId}
      onChange={changed(setContainerId)}
    />
  )
  const stepper = container && (
    <Stepper
      label="Antal på vægten"
      last={order ? orderedCountText(order) : undefined}
      value={count}
      max={MAX_CONTAINER_COUNT}
      onChange={changed(setCount)}
    />
  )
  const earlier = order && order.weighings.length > 0 && (
    <>
      <div className="hv-history">
        <span className="hv-history-title">Vejet tidligere i dag</span>
        {order.weighings.map((weighing) => (
          <div key={weighing.id} className="hv-history-row">
            <time dateTime={weighing.createdAt}>{timeLabel(weighing.createdAt)}</time>
            <span>{containersText(weighing.containerCount, weighing.containerId, byId)}</span>
            <b className="hv-num">{gramsLabel(weighing.netGrams)}</b>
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
  const pad = (
    <WeighingPad
      digits={digits}
      onDigitsChange={changed(setDigits)}
      typeDigit={typeDigit}
      grossText={digits === '' ? '' : gramsNumber(Number(digits))}
      tareLabel={tareLabel(tare)}
      tareText={`− ${gramsLabel(tareGrams(tare))}`}
      netText={net === null ? null : gramsLabel(net)}
      message={<Message problem={problem} netNotAboveZero={net !== null && net <= 0} />}
      customer={<CustomerTag customer={customer} />}
      onSave={save}
    />
  )

  if (isPhone) {
    return (
      <Sheet title={cropLabel(crop)} head={header} className="app-weighing-sheet" onClose={onClose}>
        {earlier}
        {picker}
        {stepper}
        {pad}
      </Sheet>
    )
  }
  return (
    <>
      <section className="app-weigh-line" aria-label={cropLabel(crop)}>
        {header}
        {earlier}
        <div className="app-weigh-choices">{picker}</div>
        {stepper}
      </section>
      <section className="app-weigh-input" aria-label="Vægt">
        {pad}
      </section>
    </>
  )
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
    return <FailureBanner offline={problem.offline}>{problem.text}</FailureBanner>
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

/** The crop's first container, if it has one, else no container. */
function firstContainer(crop: Crop, containers: readonly Container[]): string {
  const linked = containers.find((container) => crop.containerIds.includes(container.id))
  return linked?.id ?? NO_CONTAINER
}
