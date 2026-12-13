import { CircleX, TriangleAlert } from 'lucide-react'
import { useState } from 'react'
import { ContainerDrawing } from '../containers/ContainerIcon'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { ContainerPicker, type ContainerChoice } from '../ui/ContainerPicker'
import { customerLetter } from '../customers/customerText'
import { CustomerTag } from '../ui/CustomerTag'
import { LineHeader } from '../ui/LineHeader'
import { Sheet } from '../ui/Sheet'
import { Stepper } from '../ui/Stepper'
import { WeighingPad } from '../ui/WeighingPad'
import {
  failureText,
  gramsLabel,
  gramsNumber,
  MAX_CONTAINER_COUNT,
  netGrams,
  netNotAboveZeroText,
  tareGrams,
  tareLabel,
  typeDigit,
} from './weighingText'
import type { Weighing, WeighingsApi, WeighingsFailure } from './weighingsApi'

interface Props {
  crop: Crop
  customer: Customer
  containers: readonly Container[]
  /** The day on the device as an ISO date, sent with the weighing. */
  day: string
  isPhone: boolean
  api: WeighingsApi
  onSaved(weighing: Weighing): void
  onClose(): void
  onSessionEnded(): void
}

/** The choice in the container picker that subtracts no tare (US-VE-01 AC2). */
const NO_CONTAINER = 'none'

/** Why the weighing was not sent, or why the server did not save it. */
type Problem = 'no-weight' | 'net-not-above-zero' | WeighingsFailure

/**
 * The line being weighed (the weighing flow in the design system): the container and how many are
 * on the scale, and the gross weight typed on the keypad. The net weight is worked out at once. On
 * an iPad the line fills the middle and right columns, on a phone it opens as a sheet from the
 * bottom (WeighingSheet).
 */
export function WeighingLine({
  crop,
  customer,
  containers,
  day,
  isPhone,
  api,
  onSaved,
  onClose,
  onSessionEnded,
}: Props) {
  const [containerId, setContainerId] = useState(() => firstContainer(crop, containers))
  const [count, setCount] = useState(1)
  const [digits, setDigits] = useState('')
  const [problem, setProblem] = useState<Problem | null>(null)
  const [saving, setSaving] = useState(false)

  const container = containers.find((candidate) => candidate.id === containerId) ?? null
  const tare = { container, count }
  const net = netGrams(digits, tare)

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
    const result = await api.register({
      cropId: crop.id,
      customerId: customer.id,
      ...(container ? { containerId: container.id, containerCount: count } : {}),
      grossGrams: Number(digits),
      weighedOn: day,
    })
    setSaving(false)
    if (result.ok) onSaved(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setProblem(result.reason)
  }

  const header = (
    <LineHeader
      title={cropLabel(crop)}
      context={`Til ${customer.name}, uden bestilling`}
      letter={customerLetter(customer.name)}
    />
  )
  const choices: ContainerChoice[] = [
    { id: NO_CONTAINER, name: 'Ingen beholder', sub: `Tara ${gramsLabel(0)}` },
    ...containers.map((candidate) => ({
      id: candidate.id,
      name: candidate.name,
      sub: `Tara ${gramsLabel(candidate.tareGrams)}`,
      drawing: <ContainerDrawing icon={candidate.icon} />,
    })),
  ]
  const picker = (
    <ContainerPicker
      label="Beholder"
      layout={isPhone ? 'row' : 'cards'}
      choices={choices}
      value={containerId}
      onChange={changed(setContainerId)}
    />
  )
  const stepper = container && (
    <Stepper
      label="Antal på vægten"
      value={count}
      max={MAX_CONTAINER_COUNT}
      onChange={changed(setCount)}
    />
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
      customer={<CustomerTag name={customer.name} />}
      onSave={save}
    />
  )

  if (isPhone) {
    return (
      <Sheet title={cropLabel(crop)} head={header} className="app-weighing-sheet" onClose={onClose}>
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
        <div className="app-weigh-choices">{picker}</div>
        {stepper}
      </section>
      <section className="app-weigh-input" aria-label="Vægt">
        {pad}
      </section>
    </>
  )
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
    return <FailureBanner offline={problem === 'unavailable'}>{failureText[problem]}</FailureBanner>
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
