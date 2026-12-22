import { CircleCheck, CircleX, Flower2, Scale, Tag, TriangleAlert, WifiOff } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useBlocker } from 'react-router'
import type { ApiResult, CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { byCropLabel, cropLabel } from '../crops/cropText'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { pricesApi as defaultPricesApi, type PricesApi } from '../prices/pricesApi'
import {
  customerPricesApi as defaultCustomerPricesApi,
  type CustomerPricesApi,
} from '../prices/customerPricesApi'
import { ResolvePrice } from '../prices/ResolvePrice'
import { useDeviceStore } from '../offline/DeviceStoreContext'
import { useDrafts } from '../offline/DraftsContext'
import { useQueueState, useWeighingQueue } from '../offline/QueueContext'
import { queuedNetGrams, type QueuedWeighing, type Settled } from '../offline/queuedWeighing'
import { recallVejning, rememberVejning, type VejningSnapshot } from '../offline/vejningSnapshot'
import type { NewQueuedWeighing } from '../offline/weighingQueue'
import { useShellNotice } from '../shell/shellNotice'
import { useIsPhone } from '../shell/useIsPhone'
import {
  todaysHarvestApi as defaultTodaysHarvestApi,
  type LineWeighingFailure,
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
import { Banner, FailureBanner } from '../ui/Banner'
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
import { asWeighing, newestFirst, withQueued } from '../weighing/queuedWeighings'
import {
  canWeighWithoutOrder,
  notStoredText,
  ofOthersLine,
  rejectionText,
  weighedTodayText,
} from '../weighing/queuedText'
import { OthersWaitingBanner } from '../weighing/OthersWaitingBanner'
import { WeighedRow } from '../weighing/WeighedRow'
import { WeighingTime } from '../weighing/WeighingTime'
import { useToast } from '../ui/toastContext'
import { NewWeighingSheet, type DirectLine } from '../weighing/NewWeighingSheet'
import {
  WeighingLine,
  type CorrectionInput,
  type SaveFailure,
  type ScaleInput,
  type NewWeighingInput,
  type Waiting,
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
import { useToday } from '../weeks/useToday'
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
  | { kind: 'line'; id: string }
  | ({ kind: 'direct' } & DirectLine)
  | { kind: 'weighed'; id: string }
  /** A weighing that is only on the device (US-OF-02). */
  | { kind: 'queued'; key: string }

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
 *
 * A new weighing is stored on the device and sent from there, with and without a connection
 * (US-OF-02). Until the server has it, it is listed with «venter», and one the server rejects is on
 * top under «Skal rettes». A device that cannot store sends it directly instead.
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
  const day = useToday(today)
  const queue = useWeighingQueue()
  const { own, ofOthers, connected } = useQueueState()
  const store = useDeviceStore()
  const userId = user?.id ?? ''
  const owner = { id: userId, name: user?.name ?? '' }
  const drafts = useDrafts()
  const showShellNotice = useShellNotice()
  const current = useMemo(() => parseIsoDay(day), [day])
  const [master, setMaster] = useState<MasterData | null>(null)
  const [toWeigh, setToWeigh] = useState<ToWeighLine[] | null>(null)
  const [weighed, setWeighed] = useState<Weighing[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(
    null,
  )
  /** The lists are the device's copy, because the server could not be reached (US-OF-02). */
  const [fromDevice, setFromDevice] = useState(false)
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

  const onDevice = useMemo(() => {
    const waiting = own.filter((entry) => !entry.rejection && !entry.deleted)
    return {
      rejected: own.filter((entry) => entry.rejection),
      waiting,
      today: waiting.filter((entry) => entry.weighedOn === day),
      earlier: waiting.filter((entry) => entry.weighedOn !== day),
      keys: new Set(own.map((entry) => entry.key)),
    }
  }, [own, day])

  // Whether the page is still shown when an answer comes, or the user has left it meanwhile.
  const shown = useRef(false)
  useEffect(() => {
    shown.current = true
    return () => {
      shown.current = false
    }
  }, [])

  /** A failure is told on the page, or under the top bar when the user has left the page. */
  function report(failure: PageFailure) {
    if (shown.current) setPageFailure(failure)
    else showShellNotice(failure)
  }

  // How many weighings have left the queue. A list read meanwhile may miss one, so it is read again.
  const settledCount = useRef(0)
  const readFresh = useCallback(
    async <T, F extends string>(read: () => Promise<ApiResult<T, F>>): Promise<ApiResult<T, F>> => {
      for (;;) {
        const before = settledCount.current
        const result = await read()
        if (!result.ok || before === settledCount.current) return result
      }
    },
    [],
  )

  const { missesPrice, reload: reloadPrices } = usePriceCheck(pricesApi, customerPricesApi, day)

  // The day's lines without a weighing load on their own, so Vejning works without them.
  useEffect(() => {
    let cancelled = false
    void unweighedLinesApi.registeredOn(day).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setUnweighed(result.value)
        setUnweighedLoadFailed(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setUnweighedLoadFailed(result.reason)
    })
    return () => {
      cancelled = true
    }
    // `fromDevice` ends when the connection returns, and then they are read again.
  }, [unweighedLinesApi, day, sessionEnded, fromDevice])

  // What the lists show: read from the server, or the device's copy (or nothing) until it answers.
  const loaded = useRef<{ day: string; fromServer: boolean } | null>(null)
  const show = useCallback((lists: VejningSnapshot) => {
    setMaster({
      crops: new Map(lists.crops.map((crop) => [crop.id, crop])),
      customers: lists.customers,
      containers: lists.containers,
    })
    setWeighed(lists.weighed)
    setToWeigh(lists.toWeigh)
    setLoadFailure(null)
  }, [])

  useEffect(() => {
    const last = loaded.current
    // Read once per day, and again when the connection returns if it could not be read.
    if (last?.day === day && (last.fromServer || !connected)) return
    let cancelled = false
    void Promise.all([
      cropsApi.listCrops(true),
      customersApi.list(true),
      containersApi.list(),
      readFresh(() => api.onDay(day)),
      readFresh(() => harvestApi.toWeigh(day)),
    ]).then(async ([crops, customers, containers, weighings, lines]) => {
      if (cancelled) return
      if (crops.ok && customers.ok && containers.ok && weighings.ok && lines.ok) {
        loaded.current = { day, fromServer: true }
        show({
          crops: crops.value,
          customers: customers.value,
          containers: containers.value,
          weighed: weighings.value,
          toWeigh: lines.value,
        })
        setFromDevice(false)
        return
      }
      const failed = [crops, customers, containers, weighings, lines].find((result) => !result.ok)
      const reason = failed && !failed.ok ? failed.reason : null
      if (reason === 'session-ended') {
        // Opened without a connection, the gardener may be typing, so the dialog asks first.
        return last ? queue.noteSessionEnded() : sessionEnded('session-ended')
      }
      // The lists never answer 409, so a name conflict cannot occur here.
      if (!reason || reason === 'name-taken') return
      if (reason !== 'unavailable') return setLoadFailure(reason)
      const kept = await recallVejning(store, userId, day)
      if (cancelled) return
      loaded.current = { day, fromServer: false }
      setFromDevice(kept !== null)
      if (kept) show(kept)
      else setLoadFailure(reason)
      // Asks the server until it answers, which reads the lists again.
      queue.noteUnreachable()
    })
    return () => {
      cancelled = true
    }
  }, [
    api,
    harvestApi,
    cropsApi,
    customersApi,
    containersApi,
    day,
    sessionEnded,
    readFresh,
    show,
    connected,
    queue,
    store,
    userId,
  ])

  // A line that was already weighed in full: the weighing that filled it may be from another device,
  // so the day is read again before the gardener is shown what is weighed (AC12).
  const alreadyWeighed = onDevice.rejected
    .filter((entry) => entry.rejection === 'line-weighed' && entry.weighedOn === day)
    .map((entry) => entry.key)
    .join(' ')
  const [dayRead, setDayRead] = useState<{ of: string; ok: boolean } | null>(null)
  useEffect(() => {
    if (!alreadyWeighed) return
    let cancelled = false
    void Promise.all([
      readFresh(() => api.onDay(day)),
      readFresh(() => harvestApi.toWeigh(day)),
    ]).then(([weighings, lines]) => {
      if (cancelled) return
      if (weighings.ok) setWeighed(weighings.value)
      if (lines.ok) setToWeigh(lines.value)
      setDayRead({ of: alreadyWeighed, ok: weighings.ok })
    })
    return () => {
      cancelled = true
    }
  }, [alreadyWeighed, api, harvestApi, day, readFresh, connected])

  // Kept as it is shown, so the list opens the same without a connection. The server's lists only:
  // what waits is in the queue.
  useEffect(() => {
    if (!master || !weighed || !toWeigh || !loaded.current?.fromServer) return
    void rememberVejning(store, userId, loaded.current.day, {
      crops: [...master.crops.values()],
      customers: master.customers,
      containers: master.containers,
      weighed,
      toWeigh,
    })
  }, [store, userId, master, weighed, toWeigh])

  const customers = useMemo(
    () => new Map(master?.customers.map((customer) => [customer.id, customer])),
    [master],
  )
  const containers = useMemo(
    () => new Map(master?.containers.map((container) => [container.id, container])),
    [master],
  )
  const lines = useMemo(
    () =>
      master && toWeigh
        ? byCustomerAndCrop(
            toWeigh
              .map((line) => withQueued(line, onDevice.waiting))
              .filter((line) => line.state !== 'WEIGHED'),
            master,
          )
        : [],
    [master, toWeigh, onDevice],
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
    const reloaded = await readFresh(() => api.onDay(day))
    if (reloaded.ok) setWeighed(reloaded.value)
  }, [api, day, readFresh])

  const reloadLines = useCallback(async () => {
    const reloaded = await readFresh(() => harvestApi.toWeigh(day))
    if (reloaded.ok) setToWeigh(reloaded.value)
  }, [harvestApi, day, readFresh])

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

  /** «2.350 g pastinak til Restaurant B er gemt», with «venter» until there is a connection. */
  function savedText(
    { netGrams, cropId, customerId }: { netGrams: number; cropId: string; customerId: string },
    waits: boolean,
  ) {
    return `${weighingInSentence(netGrams, cropOf(cropId), customerName(customerId))} er gemt${waits ? ', venter' : ''}`
  }

  function addWeighed(weighing: Weighing) {
    // A weighing saved again after a lost answer may already be listed (US-OF-01).
    setWeighed((earlier) => [
      weighing,
      ...(earlier ?? []).filter((each) => each.id !== weighing.id),
    ])
  }

  function confirmSaved(weighing: Weighing) {
    showToast(savedText(weighing, false), undefined, missingPriceBadge(weighing))
    addWeighed(weighing)
  }

  // The weighings made here since the page was opened, and whether «Mangler pris» was said.
  const madeHere = useRef(new Map<string, boolean>())

  /**
   * Stores a new weighing on the device, which sends it (US-OF-02). Answers whether it could: if
   * not, it must be sent directly.
   */
  async function keep(weighing: NewQueuedWeighing & { key: string }): Promise<boolean> {
    const priceMissing = missesPrice(weighing.cropId, weighing.customerId)
    madeHere.current.set(weighing.key, priceMissing)
    try {
      await queue.add(weighing)
    } catch {
      madeHere.current.delete(weighing.key)
      return false
    }
    const netGrams = weighing.grossGrams - (weighing.containerCount ?? 0) * weighing.tareGramsEach
    showToast(
      savedText({ ...weighing, netGrams }, !queue.state().connected),
      undefined,
      priceMissing ? <MissingPriceBadge /> : undefined,
    )
    return true
  }

  /** What the scale showed, as the device keeps it. The tare is only for showing the net weight. */
  function scaleValues(input: ScaleInput) {
    const container = input.containerId ? containers.get(input.containerId) : undefined
    return {
      containerId: input.containerId,
      containerCount: input.containerCount,
      grossGrams: input.grossGrams,
      tareGramsEach: container?.tareGrams ?? 0,
    }
  }

  // The server has a weighing from the queue. It becomes an ordinary one on the lists, also while it
  // is open to be corrected.
  const onSettled = useRef<(settled: Settled) => void>(() => {})
  useEffect(() => {
    onSettled.current = ({ key, weighing, line }) => {
      settledCount.current += 1
      if (weighing?.weighedOn === day) addWeighed(weighing)
      else if (!weighing) void reloadWeighed()
      if (line?.deliveryDate === day) replaceLine(line)
      else void reloadLines()
      if (weighing) drafts.move(`queued:${key}`, `weighed:${weighing.id}`)
      setChosen((open) => {
        if (open?.kind !== 'queued' || open.key !== key) return open
        return weighing?.weighedOn === day ? { kind: 'weighed', id: weighing.id } : null
      })
      // The server decides whether the price is missing (US-VE-01 AC5).
      if (weighing?.priceStatus === 'MISSING' && madeHere.current.get(key) === false) {
        showToast(savedText(weighing, false), undefined, missingPriceBadge(weighing))
      }
    }
  })
  useEffect(() => queue.onSettled((settled) => onSettled.current(settled)), [queue])

  function replaceLine(line: ToWeighLine) {
    setToWeigh((earlier) => {
      const others = (earlier ?? []).filter((each) => each.id !== line.id)
      return line.state === 'WEIGHED' ? others : [...others, line]
    })
  }

  /**
   * Locks the page while a weighing is stored or a correction is sent. Without it another line could
   * be opened meanwhile: the answer would close that line, or a failure would have no line to show
   * on. What was typed is forgotten when it is saved, and kept when it is not. If the user has left
   * the page meanwhile, the failure is told where they are (US-OF-02).
   */
  async function whileSaving(
    typedOn: string,
    send: () => Promise<SaveFailure | null>,
  ): Promise<SaveFailure | null> {
    const draft = drafts.get(typedOn)
    drafts.set(typedOn, null)
    setSaving(true)
    try {
      const failure = await send()
      if (failure && draft) drafts.set(typedOn, draft)
      if (failure && !shown.current) showShellNotice(failure)
      return failure
    } finally {
      setSaving(false)
    }
  }

  async function saveDirect(
    direct: DirectLine,
    input: NewWeighingInput,
  ): Promise<SaveFailure | null> {
    const kept = await keep({
      ...scaleValues(input),
      key: input.idempotencyKey,
      owner,
      weighedOn: day,
      cropId: direct.cropId,
      customerId: direct.customerId,
    })
    if (kept) {
      setChosen(null)
      return null
    }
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
    const kept = await keep({
      ...scaleValues(input),
      key: input.idempotencyKey,
      owner,
      orderLineId: line.id,
      weighedOn: line.deliveryDate,
      cropId: line.cropId,
      customerId: line.customerId,
    })
    if (kept) {
      // As when the server answers below, with what the device knows of the line.
      const full =
        input.containerId === line.containerId &&
        line.weighed.numerator + (input.containerCount ?? 0) * line.weighed.denominator >=
          line.containerCount * line.weighed.denominator
      if (isPhone || full) setChosen(null)
      return null
    }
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
  function lineFailure<F extends LineWeighingFailure>(
    reason: F | 'session-ended',
    text: (reason: Exclude<F, 'session-ended'>) => string,
  ): SaveFailure | null {
    if (reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    const failure = {
      text: text(reason as Exclude<F, 'session-ended'>),
      offline: reason === 'unavailable',
    }
    if (reason === 'not-found' || reason === 'line-changed' || reason === 'line-weighed') {
      report(failure)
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

  /** «Gem ændring» on a weighing on the device, which also lets a rejected one be sent again. */
  async function saveQueued(entry: QueuedWeighing, input: CorrectionInput) {
    const values = scaleValues(input)
    try {
      await queue.change(entry.key, {
        ...values,
        cropId: input.cropId,
        customerId: input.customerId,
        // Keeping the container keeps its tare (US-VE-01 AC10).
        tareGramsEach:
          input.containerId === entry.containerId ? entry.tareGramsEach : values.tareGramsEach,
      })
    } catch {
      return { text: notStoredText, offline: false }
    }
    setChosen(null)
    const saved = correctedText(cropOf(input.cropId), customerName(input.customerId))
    showToast(queue.state().connected ? saved : `${saved}, venter`)
    return null
  }

  /** The buttons that change a weighing on the device without the figures being typed again. */
  async function changeQueued(change: () => Promise<void>) {
    setPageFailure(null)
    try {
      await change()
      setChosen(null)
    } catch {
      report({ text: notStoredText, offline: false })
    }
  }

  async function deleteQueued(entry: QueuedWeighing, named: string) {
    try {
      const undo = await queue.remove(entry.key)
      drafts.set(`queued:${entry.key}`, null)
      if (chosen?.kind === 'queued' && chosen.key === entry.key) setChosen(null)
      showToast(
        `${named} er slettet`,
        undo ? { label: 'Fortryd', onSelect: () => void changeQueued(undo) } : undefined,
      )
    } catch {
      report({ text: `Vejningen er ikke slettet. Prøv igen.`, offline: false })
    }
  }

  async function deleteWeighing(weighing: ToDelete) {
    setDeleting(null)
    setPageFailure(null)
    const named = weighingInSentence(
      weighing.netGrams,
      cropOf(weighing.cropId),
      customerName(weighing.customerId),
    )
    const queued = own.find((entry) => entry.key === weighing.id)
    if (queued) return deleteQueued(queued, named)
    const result = await api.remove(weighing.id)
    if (!result.ok) {
      const failure = changeFailure('delete', result.reason)
      if (failure) report(failure)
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
      if (failure) report(failure)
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
    if (failure) report(failure)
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
  const deliveryFees = useDeliveryFees(deliveryFeesApi, day, onFeeSessionEnded, fromDevice)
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

  const nothingAtAll =
    ready && !canWeighDirect && lines.length === 0 && weighed.length === 0 && own.length === 0

  const directCrop = chosen?.kind === 'direct' ? cropOf(chosen.cropId) : undefined
  const directCustomer = chosen?.kind === 'direct' ? customers.get(chosen.customerId) : undefined
  const lineCrop = openLine && cropOf(openLine.cropId)
  const lineCustomer = openLine && customers.get(openLine.customerId)
  const correcting =
    chosen?.kind === 'weighed' ? weighed?.find((each) => each.id === chosen.id) : undefined
  const correctingCrop = correcting && cropOf(correcting.cropId)
  const correctingCustomer = correcting && customers.get(correcting.customerId)
  const queued =
    chosen?.kind === 'queued' ? own.find((entry) => entry.key === chosen.key) : undefined
  const queuedCrop = queued && cropOf(queued.cropId)
  const queuedCustomer = queued && customers.get(queued.customerId)
  const correctingHistory =
    correcting && master && history?.id === correcting.id
      ? historyRows(
          history.changes,
          correcting.weighedOn,
          { crops: master.crops, customers, containers },
          correcting.registeredAt,
        )
      : null

  const weighedToday: readonly (Weighing | QueuedWeighing)[] = [
    ...onDevice.today,
    ...(weighed ?? []),
  ].sort(newestFirst)

  function weighedRow(weighing: Weighing) {
    return (
      <WeighedRow
        key={weighing.id}
        leading={<WeighingTime at={weighing.registeredAt} />}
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
                  onClick={(event) => setPricing({ weighing, anchor: event.currentTarget })}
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
    )
  }

  /** A weighing on the device, which opens to be corrected like a saved one. */
  function queuedRow(entry: QueuedWeighing) {
    const container = containersText(entry.containerCount ?? 0, entry.containerId, containers)
    return (
      <WeighedRow
        key={entry.key}
        leading={<WeighingTime at={entry.registeredAt} waiting={!entry.rejection} />}
        title={nameOf(entry.cropId)}
        openLabel={`Ret ${nameOf(entry.cropId)} til ${customerName(entry.customerId)}, vejet ${timeLabel(entry.registeredAt)}, ${entry.rejection ? 'skal rettes' : 'venter'}`}
        selected={!isPhone && queued?.key === entry.key}
        onOpen={() => {
          setPageFailure(null)
          setChosen({ kind: 'queued', key: entry.key })
        }}
        sub={
          <span className="hv-row-sub app-weigh-row-sub">
            <CustomerLetter customer={customers.get(entry.customerId)} />
            {container}
            {entry.weighedOn !== day && <span>{dayLabel(entry.weighedOn)}</span>}
            {entry.rejection && (
              <>
                <StatusBadge tone="danger" icon={CircleX}>
                  {entry.rejection === 'change-refused' ? 'Ikke rettet' : 'Ikke sendt'}
                </StatusBadge>
                <span className="app-weigh-reason">{rejectionText(entry)}</span>
              </>
            )}
          </span>
        }
        end={gramsLabel(queuedNetGrams(entry))}
      />
    )
  }

  /** Another gardener's weighings in words, or null if one is of a crop or customer not known here. */
  function linesOf(entries: readonly QueuedWeighing[]): string[] | null {
    const lines = entries.flatMap((entry) => {
      const crop = cropOf(entry.cropId)
      const customer = customers.get(entry.customerId)
      return crop && customer ? [ofOthersLine(crop.name, customer.name, entry, day)] : []
    })
    return lines.length === entries.length ? lines : null
  }

  /** Why it was rejected, and for a line already weighed also what is weighed today. */
  function problemOf(entry: QueuedWeighing): string {
    const reason = rejectionText(entry)
    if (entry.rejection !== 'line-weighed' || entry.weighedOn !== day) return reason
    if (dayRead?.of !== alreadyWeighed) return `${reason} Henter dagens vejninger …`
    const same = (weighed ?? []).filter(
      (each) => each.cropId === entry.cropId && each.customerId === entry.customerId,
    )
    return [reason, weighedTodayText(same, !dayRead.ok)].filter(Boolean).join(' ')
  }

  /** What is different when a weighing on the device is opened. */
  function waitingFor(entry: QueuedWeighing): Waiting {
    if (!entry.rejection) return {}
    return {
      problem: problemOf(entry),
      saveText: entry.rejection === 'server-error' ? 'Send igen' : undefined,
      onWithoutOrder: canWeighWithoutOrder(entry)
        ? () => void changeQueued(() => queue.weighWithoutOrder(entry.key))
        : undefined,
      onDiscard:
        entry.rejection === 'change-refused'
          ? () => void changeQueued(() => queue.discard(entry.key))
          : undefined,
    }
  }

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
        {!connected && owner.name && (
          <Banner tone="info" icon={WifiOff}>
            <b>Offline.</b> Du vejer som {owner.name}.
          </Banner>
        )}
        {ofOtherUsers(ofOthers).map(({ id, name, entries }) => (
          <OthersWaitingBanner
            key={id}
            name={name}
            count={entries.length}
            lines={linesOf(entries)}
          />
        ))}
        {ready && !fromDevice && unweighedLoadFailed && (
          <FailureBanner offline={unweighedLoadFailed === 'unavailable'}>
            {unweighedLoadFailureText}
          </FailureBanner>
        )}
        {ready && !fromDevice && feeCustomers.length > 0 && deliveryFees.loadFailure && (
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
            (openLine || chosen?.kind === 'direct' || correcting || queued) && !isPhone
              ? 'true'
              : 'false'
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
            {onDevice.rejected.length > 0 && (
              <ul className="hv-list" aria-label="Skal rettes">
                <ListGroup label="Skal rettes" count={onDevice.rejected.length} />
                {onDevice.rejected.map(queuedRow)}
              </ul>
            )}
            {onDevice.earlier.length > 0 && (
              <ul className="hv-list" aria-label="Venter fra tidligere dage">
                <ListGroup label="Venter fra tidligere dage" count={onDevice.earlier.length} />
                {onDevice.earlier.map(queuedRow)}
              </ul>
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
              <ListGroup label="Vejet i dag" count={weighedToday.length} done={CircleCheck} />
              {weighedToday.length === 0 && (
                <li className="app-list-empty">Ingen vejninger i dag endnu.</li>
              )}
              {weighedToday.map((each) => ('key' in each ? queuedRow(each) : weighedRow(each)))}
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
                draft={drafts.get(`line:${openLine.id}`)}
                onDraft={(draft) => drafts.set(`line:${openLine.id}`, draft)}
                waitingIds={onDevice.keys}
                onSave={(input) =>
                  whileSaving(`line:${openLine.id}`, () => saveOnLine(openLine, input))
                }
                onClose={() => setChosen(null)}
                onCloseLine={
                  // The server only closes a line whose weighings it has.
                  openLine.state === 'PARTLY_WEIGHED' &&
                  !openLine.weighings.some((weighing) => onDevice.keys.has(weighing.id))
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
                draft={drafts.get(`weighed:${correcting.id}`)}
                onDraft={(draft) => drafts.set(`weighed:${correcting.id}`, draft)}
                onClose={() => setChosen(null)}
                correcting={{
                  weighing: correcting,
                  crops: choosable.crops,
                  customers: choosable.customers,
                  history: correctingHistory,
                  onSave: (input) =>
                    whileSaving(`weighed:${correcting.id}`, () =>
                      saveCorrection(correcting, input),
                    ),
                  onDelete: () => setDeleting(correcting),
                }}
              />
            ) : queued && queuedCrop && queuedCustomer ? (
              <WeighingLine
                key={queued.key}
                crop={queuedCrop}
                customer={queuedCustomer}
                containers={master.containers}
                isPhone={isPhone}
                saving={saving}
                missesPrice={missesPrice}
                draft={drafts.get(`queued:${queued.key}`)}
                onDraft={(draft) => drafts.set(`queued:${queued.key}`, draft)}
                onClose={() => setChosen(null)}
                correcting={{
                  weighing: asWeighing(queued),
                  crops: choosable.crops,
                  customers: choosable.customers,
                  history: null,
                  onSave: (input) =>
                    whileSaving(`queued:${queued.key}`, () => saveQueued(queued, input)),
                  onDelete: () => setDeleting(asWeighing(queued)),
                  waiting: waitingFor(queued),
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
                draft={drafts.get(directKey(chosen))}
                onDraft={(draft) => drafts.set(directKey(chosen), draft)}
                onSave={(input) => whileSaving(directKey(chosen), () => saveDirect(chosen, input))}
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

/** What a weighing without an order is typed on, until it is saved. */
function directKey({ cropId, customerId }: DirectLine): string {
  return `direct:${cropId}:${customerId}`
}

/** The other users with weighings on the device, and the weighings of each, the newest first. */
function ofOtherUsers(entries: readonly QueuedWeighing[]) {
  const users = new Map<string, { id: string; name: string; entries: QueuedWeighing[] }>()
  entries.forEach((entry) => {
    // A deleted one only waits to be deleted on the server too.
    if (entry.deleted) return
    const newer = users.get(entry.owner.id)?.entries ?? []
    users.set(entry.owner.id, { ...entry.owner, entries: [entry, ...newer] })
  })
  return [...users.values()]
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
