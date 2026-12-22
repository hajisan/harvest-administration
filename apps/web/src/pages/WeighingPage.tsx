import { CircleCheck, Flower2, Scale, Tag, TriangleAlert } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useBlocker } from 'react-router'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { byCropLabel, cropInSentence, cropLabel } from '../crops/cropText'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { todayIso } from '../prices/priceText'
import { pricesApi as defaultPricesApi, type PricesApi } from '../prices/pricesApi'
import {
  customerPricesApi as defaultCustomerPricesApi,
  type CustomerPricesApi,
} from '../prices/customerPricesApi'
import { ResolvePrice } from '../prices/ResolvePrice'
import { useIsPhone } from '../shell/useIsPhone'
import {
  todaysHarvestApi as defaultTodaysHarvestApi,
  type LineFailure,
  type ToWeighLine,
  type TodaysHarvestApi,
} from '../todaysharvest/todaysHarvestApi'
import { DeliverySwitches } from '../deliveryfees/DeliverySwitches'
import { chargeableCustomers, useDeliveryFees } from '../deliveryfees/useDeliveryFees'
import {
  deliveryFeesApi as defaultDeliveryFeesApi,
  type DeliveryFeeFailure,
  type DeliveryFeesApi,
} from '../deliveryfees/deliveryFeesApi'
import { deliveryToast } from '../deliveryfees/feeText'
import { amountLabel } from '../orders/orderText'
import { AddMenu } from '../ui/AddMenu'
import { FailureBanner } from '../ui/Banner'
import { CustomerFilter } from '../ui/CustomerFilter'
import { CustomerLetter, CustomerTag } from '../ui/CustomerTag'
import { Dialog } from '../ui/Dialog'
import { EmptyState } from '../ui/EmptyState'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { Icon } from '../ui/Icon'
import { DayContext, PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import {
  changeFailureText,
  correctedText,
  historyRows,
  weighingInSentence,
  type WeighingAction,
} from '../weighing/correctionText'
import { DeleteWeighingSheet } from '../weighing/DeleteWeighingSheet'
import { MissingPriceBadge } from '../weighing/MissingPriceBadge'
import { usePriceCheck } from '../weighing/usePriceCheck'
import { WeighedRow } from '../weighing/WeighedRow'
import { useToast } from '../ui/toastContext'
import { NewWeighingSheet, type DirectLine } from '../weighing/NewWeighingSheet'
import {
  WeighingLine,
  type CorrectionInput,
  type SaveFailure,
  type NewWeighingInput,
} from '../weighing/WeighingLine'
import {
  closeFailureText,
  containersText,
  failureText,
  gramsLabel,
  lineInSentence,
  lineWeighingFailureText,
  loadFailureText,
  notWeighedTitle,
  partlyWeighedText,
} from '../weighing/weighingText'
import {
  weighingsApi as defaultWeighingsApi,
  type ChangeFailure,
  type Weighing,
  type WeighingChange,
  type WeighingsApi,
} from '../weighing/weighingsApi'
import { DeleteUnweighedLineSheet } from '../unweighedlines/DeleteUnweighedLineSheet'
import {
  unweighedLinesApi as defaultUnweighedLinesApi,
  type UnweighedLine,
  type UnweighedLinesApi,
} from '../unweighedlines/unweighedLinesApi'
import {
  UnweighedLineSheet,
  type SaveProblem,
  type UnweighedLineValues,
} from '../unweighedlines/UnweighedLineSheet'
import { quantityAndPrice, unweighedLineFailureText } from '../unweighedlines/unweighedLineText'
import { newEntryKey } from '../weighing/entryKey'
import { dayLabel, timeLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, parseIsoDay } from '../weeks/weeks'
import { Presence } from '../ui/Presence'

interface Props {
  /** Replaced in tests. */
  api?: WeighingsApi
  harvestApi?: TodaysHarvestApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  containersApi?: ContainersApi
  pricesApi?: PricesApi
  customerPricesApi?: CustomerPricesApi
  deliveryFeesApi?: DeliveryFeesApi
  unweighedLinesApi?: UnweighedLinesApi
  /** Today on the device as an ISO date. Replaced in tests. */
  today?: string
}

interface MasterData {
  /** Archived ones included, so a line ordered before archiving keeps its names. */
  crops: Map<string, Crop>
  customers: Customer[]
  containers: Container[]
}

/** What is open in the middle column, or in the sheet on a phone. */
type Chosen =
  { kind: 'line'; id: string } | ({ kind: 'direct' } & DirectLine) | { kind: 'weighed'; id: string }

/**
 * The sheet for a line without a weighing: a new one with the key that saves it once (US-OF-01), or
 * one to change.
 */
type LineSheet = { key: string; line?: undefined } | { key?: undefined; line: UnweighedLine }

/** A weighing the gardener has asked to delete, named for the dialog and the toast. */
interface ToDelete {
  id: string
  netGrams: number
  cropId: string
  customerId: string
}

/** A message over the list about something the page did, not the line being weighed. */
interface PageFailure {
  text: string
  offline: boolean
}

/**
 * Vejning (US-VE-01, US-VE-04): the gardener weighs what was harvested today. The list shows the
 * lines harvested in Dagens høst that are not weighed in full, with customer and crop filled in, and
 * under «Vejet i dag» what has been weighed. A partly weighed line stays on the list with «Vejet 2
 * af 3» until the rest is weighed or the gardener closes it. Leaving the page with lines not weighed
 * asks first (AC3). «Ny vejning uden bestilling» weighs anything else, e.g. surplus for the farm
 * shop. «Linje uden vejning» notes something that is not weighed, e.g. flowers, for the monthly
 * statement, and the day's lines are under «Uden vejning», where they open to be changed or removed
 * (US-MO-04).
 */
export function WeighingPage({
  api = defaultWeighingsApi,
  harvestApi = defaultTodaysHarvestApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  containersApi = defaultContainersApi,
  pricesApi = defaultPricesApi,
  customerPricesApi = defaultCustomerPricesApi,
  deliveryFeesApi = defaultDeliveryFeesApi,
  unweighedLinesApi = defaultUnweighedLinesApi,
  today,
}: Props) {
  const { user, sessionEnded } = useAuth()
  const canSetPrices = user?.roles.includes('ADMIN') ?? false
  const showToast = useToast()
  const isPhone = useIsPhone()
  const day = useMemo(() => today ?? todayIso(), [today])
  const current = useMemo(() => parseIsoDay(day), [day])
  const [master, setMaster] = useState<MasterData | null>(null)
  const [toWeigh, setToWeigh] = useState<ToWeighLine[] | null>(null)
  const [weighed, setWeighed] = useState<Weighing[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(
    null,
  )
  const [pageFailure, setPageFailure] = useState<PageFailure | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [chosen, setChosen] = useState<Chosen | null>(null)
  const [saving, setSaving] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const [pricing, setPricing] = useState<{ weighing: Weighing; anchor: HTMLElement } | null>(null)
  const [history, setHistory] = useState<{ id: string; changes: WeighingChange[] } | null>(null)
  const [deleting, setDeleting] = useState<ToDelete | null>(null)
  const [unweighed, setUnweighed] = useState<UnweighedLine[] | null>(null)
  const [unweighedLoadFailed, setUnweighedLoadFailed] = useState<CommonFailure | null>(null)
  const [lineSheet, setLineSheet] = useState<LineSheet | null>(null)
  const [deletingLine, setDeletingLine] = useState<UnweighedLine | null>(null)

  const { missesPrice, reload: reloadPrices } = usePriceCheck(pricesApi, customerPricesApi, day)

  // The day's lines without a weighing load on their own, so Vejning works without them.
  useEffect(() => {
    let cancelled = false
    void unweighedLinesApi.registeredOn(day).then((result) => {
      if (cancelled) return
      if (result.ok) setUnweighed(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setUnweighedLoadFailed(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [unweighedLinesApi, day, sessionEnded])

  useEffect(() => {
    let cancelled = false
    Promise.all([
      cropsApi.listCrops(true),
      customersApi.list(true),
      containersApi.list(),
      api.onDay(day),
      harvestApi.toWeigh(day),
    ]).then(([crops, customers, containers, weighings, lines]) => {
      if (cancelled) return
      if (crops.ok && customers.ok && containers.ok && weighings.ok && lines.ok) {
        setMaster({
          crops: new Map(crops.value.map((crop) => [crop.id, crop])),
          customers: customers.value,
          containers: containers.value,
        })
        setWeighed(weighings.value)
        setToWeigh(lines.value)
        return
      }
      const failed = [crops, customers, containers, weighings, lines].find((result) => !result.ok)
      const reason = failed && !failed.ok ? failed.reason : null
      if (reason === 'session-ended') sessionEnded('session-ended')
      // The lists never answer 409, so a name conflict cannot occur here.
      else if (reason && reason !== 'name-taken') setLoadFailure(reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, harvestApi, cropsApi, customersApi, containersApi, day, sessionEnded])

  const customers = useMemo(
    () => new Map(master?.customers.map((customer) => [customer.id, customer])),
    [master],
  )
  const containers = useMemo(
    () => new Map(master?.containers.map((container) => [container.id, container])),
    [master],
  )
  const lines = useMemo(
    () => (master && toWeigh ? byCustomerAndCrop(toWeigh, master) : []),
    [master, toWeigh],
  )

  // AC3: a link, a tab or the browser's back button away from Vejning asks first while harvested
  // lines are not weighed. Logging out, or the session ending, unmounts the page before the
  // navigation to login, so it is never stopped.
  const blocker = useBlocker(
    ({ currentLocation, nextLocation }) =>
      lines.length > 0 && currentLocation.pathname !== nextLocation.pathname,
  )

  const filterCustomers = useMemo(() => {
    const counts = new Map<string, number>()
    lines.forEach((line) => counts.set(line.customerId, (counts.get(line.customerId) ?? 0) + 1))
    return [...counts].flatMap(([id, count]) => {
      const customer = customers.get(id)
      return customer ? [{ id, name: customer.name, tagColour: customer.tagColour, count }] : []
    })
  }, [lines, customers])
  // A customer whose lines are all weighed leaves the filter, and the list shows everyone again.
  const shownFilter = filterCustomers.some((customer) => customer.id === filter) ? filter : null
  const shownLines = shownFilter ? lines.filter((line) => line.customerId === shownFilter) : lines

  // On an iPad the first line to weigh is open until the gardener chooses another.
  const chosenLine =
    chosen?.kind === 'line' ? lines.find((line) => line.id === chosen.id) : undefined
  const openLine = chosenLine ?? (!isPhone && chosen === null ? shownLines[0] : undefined)

  const reloadWeighed = useCallback(async () => {
    const reloaded = await api.onDay(day)
    if (reloaded.ok) setWeighed(reloaded.value)
  }, [api, day])

  const reloadLines = useCallback(async () => {
    const reloaded = await harvestApi.toWeigh(day)
    if (reloaded.ok) setToWeigh(reloaded.value)
  }, [harvestApi, day])

  // A weighing opened to be corrected shows its history (US-VE-02 AC3).
  const correctingId = chosen?.kind === 'weighed' ? chosen.id : null
  useEffect(() => {
    if (!correctingId) return
    let cancelled = false
    void api.history(correctingId).then((result) => {
      if (!cancelled && result.ok) setHistory({ id: correctingId, changes: result.value })
    })
    return () => {
      cancelled = true
    }
  }, [api, correctingId])

  function cropOf(id: string) {
    return master?.crops.get(id)
  }

  const pricingCrop = pricing && cropOf(pricing.weighing.cropId)

  function nameOf(cropId: string) {
    const crop = cropOf(cropId)
    return crop ? cropLabel(crop) : '–'
  }

  function customerName(id: string) {
    return customers.get(id)?.name ?? '–'
  }

  function confirmSaved(weighing: Weighing) {
    const crop = cropOf(weighing.cropId)
    showToast(
      `${gramsLabel(weighing.netGrams)} ${crop ? cropInSentence(crop) : ''} til ${customerName(weighing.customerId)} er gemt`,
      undefined,
      missingPriceBadge(weighing),
    )
    // A weighing saved again after a lost answer may already be listed (US-OF-01).
    setWeighed((earlier) => [
      weighing,
      ...(earlier ?? []).filter((each) => each.id !== weighing.id),
    ])
  }

  function replaceLine(line: ToWeighLine) {
    setToWeigh((earlier) => {
      const others = (earlier ?? []).filter((each) => each.id !== line.id)
      return line.state === 'WEIGHED' ? others : [...others, line]
    })
  }

  /**
   * Locks the page while a weighing or a correction is sent. Without it another line could be
   * opened meanwhile: the answer would close that line, or a failure would have no line to show on.
   */
  async function whileSaving(send: () => Promise<SaveFailure | null>): Promise<SaveFailure | null> {
    setSaving(true)
    try {
      return await send()
    } finally {
      setSaving(false)
    }
  }

  async function saveDirect(
    direct: DirectLine,
    input: NewWeighingInput,
  ): Promise<SaveFailure | null> {
    const result = await api.register({
      cropId: direct.cropId,
      customerId: direct.customerId,
      ...input,
      weighedOn: day,
    })
    if (result.ok) {
      confirmSaved(result.value)
      setChosen(null)
      return null
    }
    if (result.reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    return { text: failureText[result.reason], offline: result.reason === 'unavailable' }
  }

  async function saveOnLine(
    line: ToWeighLine,
    input: NewWeighingInput,
  ): Promise<SaveFailure | null> {
    const result = await harvestApi.weighLine(line.id, input)
    if (result.ok) {
      confirmSaved(result.value.weighing)
      replaceLine(result.value.line)
      // A line weighed in full gives way to the next one, and a phone closes the sheet. A partly
      // weighed line stays open on an iPad with what is left.
      if (isPhone || result.value.line.state === 'WEIGHED') setChosen(null)
      return null
    }
    return lineFailure(result.reason, lineWeighingFailureText)
  }

  /**
   * A failed request about a line. A cancelled or changed line is read again and the message stands
   * over the list, because the line may have gone. Other failures stay with the line.
   */
  function lineFailure(
    reason: LineFailure,
    text: (reason: Exclude<LineFailure, 'session-ended'>) => string,
  ): SaveFailure | null {
    if (reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    const failure = { text: text(reason), offline: reason === 'unavailable' }
    if (reason === 'not-found' || reason === 'line-changed') {
      setPageFailure(failure)
      setChosen(null)
      void reloadLines()
      return null
    }
    return failure
  }

  /** A failed change to a saved weighing, as the line or the page shows it. */
  function changeFailure(action: WeighingAction, reason: ChangeFailure): SaveFailure | null {
    if (reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    return { text: changeFailureText(action, reason), offline: reason === 'unavailable' }
  }

  async function saveCorrection(weighing: Weighing, input: CorrectionInput) {
    const result = await api.correct(weighing.id, input)
    if (!result.ok) return changeFailure('correct', result.reason)
    const corrected = result.value
    setWeighed((earlier) =>
      (earlier ?? []).map((each) => (each.id === corrected.id ? corrected : each)),
    )
    setChosen(null)
    showToast(
      correctedText(cropOf(corrected.cropId), customerName(corrected.customerId)),
      undefined,
      missingPriceBadge(corrected),
    )
    // A weighing on an order line changes how much of the line is weighed.
    void reloadLines()
    return null
  }

  async function deleteWeighing(weighing: ToDelete) {
    setDeleting(null)
    setPageFailure(null)
    const named = weighingInSentence(
      weighing.netGrams,
      cropOf(weighing.cropId),
      customerName(weighing.customerId),
    )
    const result = await api.remove(weighing.id)
    if (!result.ok) {
      const failure = changeFailure('delete', result.reason)
      if (failure) setPageFailure(failure)
      return
    }
    setWeighed((earlier) => (earlier ?? []).filter((each) => each.id !== weighing.id))
    if (chosen?.kind === 'weighed' && chosen.id === weighing.id) setChosen(null)
    void reloadLines()
    showToast(`${named} er slettet`, {
      label: 'Fortryd',
      onSelect: () => void restoreWeighing(weighing.id, named),
    })
  }

  /** «Fortryd» after a deletion (US-VE-02 AC4): the weighing counts again. */
  async function restoreWeighing(id: string, named: string) {
    setPageFailure(null)
    const result = await api.restore(id)
    if (!result.ok) {
      const failure = changeFailure('restore', result.reason)
      if (failure) setPageFailure(failure)
      return
    }
    showToast(`${named} er gendannet`)
    void reloadWeighed()
    void reloadLines()
  }

  async function setClosed(line: ToWeighLine, closed: boolean) {
    setPageFailure(null)
    const named = lineInSentence(cropOf(line.cropId), customerName(line.customerId))
    const result = await harvestApi.setClosed(line.id, closed)
    if (result.ok) {
      replaceLine(result.value)
      if (closed) {
        setChosen(null)
        showToast(`${named} er afsluttet`, {
          label: 'Fortryd',
          onSelect: () => void setClosed(result.value, false),
        })
      } else {
        showToast(`${named} er åbnet igen`)
      }
      return
    }
    const failure = lineFailure(result.reason, (reason) => closeFailureText(named, closed, reason))
    if (failure) setPageFailure(failure)
  }

  const ready = master && weighed && toWeigh
  const choosable = useMemo(
    () => ({
      crops: master
        ? [...master.crops.values()].filter((crop) => !crop.archived).sort(byCropLabel)
        : [],
      customers: master ? master.customers.filter((customer) => !customer.archived) : [],
    }),
    [master],
  )
  const canWeighDirect = choosable.crops.length > 0 && choosable.customers.length > 0
  // Only an invoiced customer is on a monthly statement (US-MO-04 AC4).
  const invoicedCustomers = useMemo(
    () => choosable.customers.filter((customer) => customer.invoiced),
    [choosable],
  )
  const addItems = [
    ...(canWeighDirect
      ? [{ label: 'Ny vejning uden bestilling', icon: Scale, onSelect: () => setChoosing(true) }]
      : []),
    ...(invoicedCustomers.length > 0 && unweighed
      ? [
          {
            label: 'Linje uden vejning',
            icon: Flower2,
            onSelect: () => setLineSheet({ key: newEntryKey() }),
          },
        ]
      : []),
  ]
  const onFeeSessionEnded = useCallback(() => sessionEnded('session-ended'), [sessionEnded])
  const deliveryFees = useDeliveryFees(deliveryFeesApi, day, onFeeSessionEnded)
  const feeCustomers = useMemo(
    () => (master ? chargeableCustomers(master.customers) : []),
    [master],
  )
  const deliverySwitches = ready && deliveryFees.setFor && feeCustomers.length > 0 && (
    <DeliverySwitches
      customers={feeCustomers}
      setFor={deliveryFees.setFor}
      onChange={(customer, set) => void changeDeliveryFee(customer, set)}
    />
  )

  /** US-PR-07 AC2 and AC4: the switch sets or removes the fee for the customer and today. */
  async function changeDeliveryFee(customer: Customer, set: boolean) {
    setPageFailure(null)
    const result = await deliveryFees.change(customer.id, set)
    if (result.ok) showToast(deliveryToast(customer.name, set))
    else if (result.reason !== 'session-ended') {
      setPageFailure(deliveryFeeFailure(customer.name, set, result.reason))
    }
  }
  /**
   * Saves a new line for today, the day on the device, or a change (US-MO-04 AC1, AC5). A new line
   * keeps the sheet's key, so saving again after a lost answer saves it once (US-OF-01).
   */
  async function saveUnweighedLine(
    sheet: LineSheet,
    values: UnweighedLineValues,
  ): Promise<SaveProblem | null> {
    const fields = {
      customerId: values.customerId,
      description: values.description,
      quantity: values.quantity,
      unitPrice: values.unitPrice,
    }
    const result = sheet.line
      ? await unweighedLinesApi.change(sheet.line.id, fields)
      : await unweighedLinesApi.register({
          ...fields,
          idempotencyKey: sheet.key,
          lineDate: day,
          source: 'VEJNING',
        })
    if (!result.ok) {
      if (result.reason === 'session-ended') {
        sessionEnded('session-ended')
        return null
      }
      return {
        text: unweighedLineFailureText[result.reason],
        offline: result.reason === 'unavailable',
      }
    }
    const saved = result.value
    // A change stays in its place, and a new line comes last, as the API orders them.
    setUnweighed((shown) =>
      sheet.line
        ? (shown ?? []).map((line) => (line.id === saved.id ? saved : line))
        : [...(shown ?? []).filter((line) => line.id !== saved.id), saved],
    )
    setLineSheet(null)
    showToast(
      `${saved.description} til ${customerName(saved.customerId)} er ${sheet.line ? 'rettet' : 'gemt'}`,
    )
    return null
  }

  /** Removes a line after «Slet linje?» (US-MO-04 AC5). It cannot be undone from the toast. */
  async function deleteUnweighedLine(line: UnweighedLine) {
    setDeletingLine(null)
    setPageFailure(null)
    const result = await unweighedLinesApi.remove(line.id)
    if (result.ok) {
      setUnweighed((shown) => (shown ?? []).filter((other) => other.id !== line.id))
      showToast(`${line.description} til ${customerName(line.customerId)} er slettet`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else {
      setPageFailure({
        text: `${line.description} er ikke slettet. ${unweighedLineFailureText[result.reason]}`,
        offline: result.reason === 'unavailable',
      })
    }
  }

  const nothingAtAll = ready && !canWeighDirect && lines.length === 0 && weighed.length === 0

  const directCrop = chosen?.kind === 'direct' ? cropOf(chosen.cropId) : undefined
  const directCustomer = chosen?.kind === 'direct' ? customers.get(chosen.customerId) : undefined
  const lineCrop = openLine && cropOf(openLine.cropId)
  const lineCustomer = openLine && customers.get(openLine.customerId)
  const correcting =
    chosen?.kind === 'weighed' ? weighed?.find((each) => each.id === chosen.id) : undefined
  const correctingCrop = correcting && cropOf(correcting.cropId)
  const correctingCustomer = correcting && customers.get(correcting.customerId)
  const correctingHistory =
    correcting && master && history?.id === correcting.id
      ? historyRows(
          history.changes,
          correcting.weighedOn,
          { crops: master.crops, customers, containers },
          correcting.registeredAt,
        )
      : null

  return (
    <main className="app-page">
      <PageHeader
        title="Vejning"
        context={<DayContext day={dayLabel(current)} week={weekLabel(isoWeekOf(current).week)} />}
        controls={deliverySwitches || undefined}
        actions={
          ready &&
          addItems.length > 0 && (
            <div inert={saving}>
              <AddMenu label="Tilføj" items={addItems} />
            </div>
          )
        }
      />
      <div className="app-page-body">
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {loadFailureText[loadFailure]}
          </FailureBanner>
        )}
        {pageFailure && (
          <FailureBanner offline={pageFailure.offline}>{pageFailure.text}</FailureBanner>
        )}
        {ready && unweighedLoadFailed && (
          <FailureBanner offline={unweighedLoadFailed === 'unavailable'}>
            {unweighedLoadFailureText}
          </FailureBanner>
        )}
        {ready && feeCustomers.length > 0 && deliveryFees.loadFailure && (
          <FailureBanner offline={deliveryFees.loadFailure === 'unavailable'}>
            {deliveryFeesLoadFailureText}
          </FailureBanner>
        )}
        {!ready && !loadFailure && <Loading text="Henter dagens høst og vejninger …" />}
        {nothingAtAll && (
          <EmptyState icon={Scale} title="Der er intet at veje til endnu">
            Vejning kræver afgrøder og kunder. En administrator opretter dem under Indstillinger.
          </EmptyState>
        )}
      </div>

      {ready && !nothingAtAll && (
        <div
          className="app-weigh"
          data-line={
            (openLine || chosen?.kind === 'direct' || correcting) && !isPhone ? 'true' : 'false'
          }
        >
          <section className="app-split-list" aria-label="Vejninger" inert={saving}>
            {filterCustomers.length > 1 && (
              <div className="app-list-top">
                <CustomerFilter
                  customers={filterCustomers}
                  chosen={shownFilter}
                  onChoose={(id) => {
                    setFilter(id)
                    setChosen(null)
                  }}
                  countLabel={(customer) => `${customer.name}, ${customer.count} ikke vejet`}
                />
              </div>
            )}
            <ul className="hv-list" aria-label="Ikke vejet">
              <ListGroup label="Ikke vejet" count={shownLines.length} />
              {shownLines.length === 0 && (
                <li className="app-list-empty">Ingen høstede varer venter på vejning.</li>
              )}
              {shownLines.map((line) => (
                <ListRow
                  key={line.id}
                  title={nameOf(line.cropId)}
                  sub={
                    // A partly weighed line shows the customer's disc next to the badge, as line 2
                    // with a badge on the board, so the badge always fits the narrow list.
                    <span className="hv-row-sub app-weigh-row-sub">
                      {line.state === 'PARTLY_WEIGHED' ? (
                        <>
                          <CustomerLetter customer={customers.get(line.customerId)} />
                          <StatusBadge tone="warn" icon={Scale}>
                            {partlyWeighedText(line)}
                          </StatusBadge>
                        </>
                      ) : (
                        <CustomerTag customer={customers.get(line.customerId)} />
                      )}
                    </span>
                  }
                  end={containersText(line.containerCount, line.containerId, containers)}
                  selected={!isPhone && openLine?.id === line.id}
                  onSelect={() => {
                    setPageFailure(null)
                    setChosen({ kind: 'line', id: line.id })
                  }}
                />
              ))}
            </ul>
            <ul className="hv-list" aria-label="Vejet i dag">
              <ListGroup label="Vejet i dag" count={weighed.length} done={CircleCheck} />
              {weighed.length === 0 && (
                <li className="app-list-empty">Ingen vejninger i dag endnu.</li>
              )}
              {weighed.map((weighing) => (
                <WeighedRow
                  key={weighing.id}
                  leading={
                    <time className="app-weigh-time" dateTime={weighing.registeredAt}>
                      {timeLabel(weighing.registeredAt)}
                    </time>
                  }
                  title={nameOf(weighing.cropId)}
                  openLabel={`Ret ${nameOf(weighing.cropId)} til ${customerName(weighing.customerId)}, vejet ${timeLabel(weighing.registeredAt)}`}
                  selected={!isPhone && correcting?.id === weighing.id}
                  onOpen={() => {
                    setPageFailure(null)
                    setChosen({ kind: 'weighed', id: weighing.id })
                  }}
                  sub={
                    <span className="hv-row-sub app-weigh-row-sub">
                      <CustomerLetter customer={customers.get(weighing.customerId)} />
                      {containersText(weighing.containerCount, weighing.containerId, containers)}
                      {weighing.priceStatus === 'MISSING' &&
                        (canSetPrices ? (
                          <button
                            type="button"
                            className="hv-badge hv-badge-warn hv-badge-btn"
                            aria-haspopup="dialog"
                            onClick={(event) =>
                              setPricing({ weighing, anchor: event.currentTarget })
                            }
                          >
                            <Icon icon={Tag} />
                            Mangler pris
                          </button>
                        ) : (
                          <MissingPriceBadge />
                        ))}
                    </span>
                  }
                  end={gramsLabel(weighing.netGrams)}
                />
              ))}
            </ul>
            {unweighed && unweighed.length > 0 && (
              <ul className="hv-list" aria-label="Uden vejning">
                <ListGroup label="Uden vejning" count={unweighed.length} />
                {unweighed.map((line) => (
                  <WeighedRow
                    key={line.id}
                    leading={<Icon icon={Flower2} />}
                    title={line.description}
                    openLabel={`Ret ${line.description} til ${customerName(line.customerId)}`}
                    selected={false}
                    onOpen={() => {
                      setPageFailure(null)
                      setLineSheet({ line })
                    }}
                    sub={
                      <span className="hv-row-sub app-weigh-row-sub">
                        <CustomerLetter customer={customers.get(line.customerId)} />
                        {quantityAndPrice(line.quantity, Number(line.unitPrice))}
                      </span>
                    }
                    end={amountLabel(Number(line.amount))}
                  />
                ))}
              </ul>
            )}
          </section>

          <Presence animated={isPhone}>
            {openLine && lineCrop && lineCustomer ? (
              <WeighingLine
                // A new weighing on the line starts again from what is left of the order.
                key={`${openLine.id}-${openLine.weighings.length}`}
                crop={lineCrop}
                customer={lineCustomer}
                containers={master.containers}
                order={openLine}
                isPhone={isPhone}
                saving={saving}
                missesPrice={missesPrice}
                onSave={(input) => whileSaving(() => saveOnLine(openLine, input))}
                onClose={() => setChosen(null)}
                onCloseLine={
                  openLine.state === 'PARTLY_WEIGHED'
                    ? () => void setClosed(openLine, true)
                    : undefined
                }
                onDeleteEarlier={(weighing) =>
                  setDeleting({
                    id: weighing.id,
                    netGrams: weighing.netGrams,
                    cropId: openLine.cropId,
                    customerId: openLine.customerId,
                  })
                }
              />
            ) : correcting && correctingCrop && correctingCustomer ? (
              <WeighingLine
                key={`${correcting.id}-${correcting.grossGrams}-${correcting.cropId}-${correcting.customerId}`}
                crop={correctingCrop}
                customer={correctingCustomer}
                containers={master.containers}
                isPhone={isPhone}
                saving={saving}
                missesPrice={missesPrice}
                onClose={() => setChosen(null)}
                correcting={{
                  weighing: correcting,
                  crops: choosable.crops,
                  customers: choosable.customers,
                  history: correctingHistory,
                  onSave: (input) => whileSaving(() => saveCorrection(correcting, input)),
                  onDelete: () => setDeleting(correcting),
                }}
              />
            ) : chosen?.kind === 'direct' && directCrop && directCustomer ? (
              <WeighingLine
                key={`${directCrop.id}-${directCustomer.id}`}
                crop={directCrop}
                customer={directCustomer}
                containers={master.containers}
                isPhone={isPhone}
                saving={saving}
                missesPrice={missesPrice}
                onSave={(input) => whileSaving(() => saveDirect(chosen, input))}
                onClose={() => setChosen(null)}
              />
            ) : (
              !isPhone && (
                <p className="app-split-hint app-weigh-hint">
                  {lines.length === 0
                    ? 'Det høstede er vejet. Tryk på Tilføj for at veje noget, der ikke er bestilt.'
                    : 'Vælg en vare på listen for at veje den.'}
                </p>
              )
            )}
          </Presence>
        </div>
      )}

      <Presence>
        {choosing && master && (
          <NewWeighingSheet
            crops={choosable.crops}
            customers={choosable.customers}
            onStart={(line) => {
              setChoosing(false)
              setPageFailure(null)
              setChosen({ kind: 'direct', ...line })
            }}
            onClose={() => setChoosing(false)}
          />
        )}
      </Presence>

      <Presence>
        {lineSheet && (
          <UnweighedLineSheet
            customers={lineCustomers(invoicedCustomers, lineSheet.line, customers)}
            line={lineSheet.line}
            onSave={(values) => saveUnweighedLine(lineSheet, values)}
            onDelete={
              lineSheet.line
                ? () => {
                    setDeletingLine(lineSheet.line)
                    setLineSheet(null)
                  }
                : undefined
            }
            onClose={() => setLineSheet(null)}
          />
        )}
      </Presence>

      <Presence>
        {deletingLine && (
          <DeleteUnweighedLineSheet
            line={`${deletingLine.description} til ${customerName(deletingLine.customerId)}`}
            onDelete={() => void deleteUnweighedLine(deletingLine)}
            onClose={() => setDeletingLine(null)}
          />
        )}
      </Presence>

      <Presence>
        {deleting && (
          <DeleteWeighingSheet
            weighing={weighingInSentence(
              deleting.netGrams,
              cropOf(deleting.cropId),
              customerName(deleting.customerId),
            )}
            onDelete={() => void deleteWeighing(deleting)}
            onClose={() => setDeleting(null)}
          />
        )}
      </Presence>

      <Presence>
        {pricing && pricingCrop && (
          <ResolvePrice
            weighing={pricing.weighing}
            crop={pricingCrop}
            customerName={customerName(pricing.weighing.customerId)}
            current={current}
            anchor={pricing.anchor}
            isPhone={isPhone}
            pricesApi={pricesApi}
            customerPricesApi={customerPricesApi}
            weighingsApi={api}
            onResolved={() => {
              void reloadWeighed()
              reloadPrices()
            }}
            onClose={() => setPricing(null)}
          />
        )}
      </Presence>

      <Presence>
        {blocker.state === 'blocked' && (
          <Dialog
            title={notWeighedTitle(lines.length)}
            icon={TriangleAlert}
            safe={{ label: 'Vej færdigt', onSelect: () => blocker.reset() }}
            other={{ label: 'Forlad Vejning', onSelect: () => blocker.proceed() }}
          >
            <ul className="app-dialog-list">
              {lines.map((line) => (
                <li key={line.id}>
                  <CustomerLetter customer={customers.get(line.customerId)} />
                  {nameOf(line.cropId)}, {customerName(line.customerId)}
                </li>
              ))}
            </ul>
            <p>De bliver på listen, til de er vejet.</p>
          </Dialog>
        )}
      </Presence>
    </main>
  )
}

/** «Mangler pris» for the toast of a saved weighing, as the server answered it (US-VE-01 AC5). */
function missingPriceBadge(weighing: Weighing) {
  return weighing.priceStatus === 'MISSING' ? <MissingPriceBadge /> : undefined
}

/**
 * The lines in the order the customers come from the API and then by crop, so the list reads per
 * customer (AC1) and a row never moves when it is weighed.
 */
function byCustomerAndCrop(lines: readonly ToWeighLine[], master: MasterData): ToWeighLine[] {
  const order = new Map(master.customers.map((customer, index) => [customer.id, index]))
  const name = (line: ToWeighLine) => {
    const crop = master.crops.get(line.cropId)
    return crop ? cropLabel(crop) : ''
  }
  return [...lines].sort(
    (a, b) =>
      (order.get(a.customerId) ?? 0) - (order.get(b.customerId) ?? 0) ||
      name(a).localeCompare(name(b), 'da'),
  )
}

const unweighedLoadFailureText =
  'Dagens linjer uden vejning kunne ikke hentes, så de vises ikke. Prøv igen.'

/**
 * The customers a line can have: the invoiced ones that are not archived, and the line's own
 * customer when it is changed, so the sheet always shows who the line is for.
 */
function lineCustomers(
  invoiced: readonly Customer[],
  line: UnweighedLine | undefined,
  all: ReadonlyMap<string, Customer>,
): Customer[] {
  const own = line ? all.get(line.customerId) : undefined
  return own && !invoiced.includes(own) ? [...invoiced, own] : [...invoiced]
}

const deliveryFeesLoadFailureText =
  'Leveringerne i dag kunne ikke hentes, så kontakterne til leveringsgebyr vises ikke. Prøv igen.'

/** Why the switch for the delivery fee did not change, with the customer's name. */
function deliveryFeeFailure(
  customerName: string,
  set: boolean,
  reason: Exclude<DeliveryFeeFailure, 'session-ended'>,
): PageFailure {
  const notDone = `Leveringen til ${customerName} er ikke ${set ? 'noteret' : 'fjernet'}.`
  switch (reason) {
    case 'unavailable':
      return { text: `${notDone} Der er ingen forbindelse.`, offline: true }
    case 'conflict':
      return {
        text: `${notDone} Der er ikke sat et leveringsgebyr for i dag. En administrator sætter det under Indstillinger, Organisation.`,
        offline: false,
      }
    case 'forbidden':
      return { text: `${notDone} Du har ikke adgang til at notere leveringer.`, offline: false }
    case 'not-found':
      return { text: `${notDone} Kunden findes ikke længere.`, offline: false }
    case 'invalid':
      return { text: `${notDone} Prøv igen.`, offline: false }
  }
}
