import { CalendarClock, ChevronLeft, ChevronRight, Lock, UserX } from 'lucide-react'
import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  containersApi as defaultContainersApi,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type CropsApi } from '../crops/cropsApi'
import { customersApi as defaultCustomersApi, type CustomersApi } from '../customers/customersApi'
import { CellEditor } from '../orders/CellEditor'
import { loadFailureText } from '../orders/failureText'
import { OrderDayList } from '../orders/OrderDayList'
import { OrderGrid } from '../orders/OrderGrid'
import {
  cellLines,
  groupByCategory,
  nameOf,
  BUSY_FROM,
  otherCustomers,
  toHarvestByDay,
  type MasterData,
} from '../orders/orderModel'
import {
  ordersApi as defaultOrdersApi,
  type OrderCrop,
  type OrderDay,
  type OrdersApi,
  type OrdersFailure,
  type OrderWeek,
} from '../orders/ordersApi'
import { amountLabel } from '../orders/orderText'
import { useIsPhone } from '../shell/useIsPhone'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { CustomerLetter, CustomerTag } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { IconButton } from '../ui/IconButton'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
import { Sheet } from '../ui/Sheet'
import { useToast } from '../ui/toastContext'
import { dayInSentence, weekDatesLabel, weekLabel } from '../weeks/dateText'
import {
  isoDay,
  isoWeekOf,
  parseIsoDay,
  shiftWeek,
  today as localToday,
  type Day,
} from '../weeks/weeks'
import { Presence } from '../ui/Presence'

interface Props {
  /** Replaced in tests. */
  api?: OrdersApi
  cropsApi?: CropsApi
  containersApi?: ContainersApi
  customersApi?: CustomersApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

interface ShownWeek {
  weekYear: number
  week: number
}

/** The cell whose panel is open: a crop on a day. */
interface OpenCell {
  itemId: string
  date: string
}

/**
 * Bestilling, the kitchen's one page (US-BE-01). It opens on the current week. On an iPad it is a
 * week grid with the plan's crops as rows and Monday to Saturday as columns. On a phone it shows
 * one day at a time. A cell opens a panel where the kitchen orders number × container with a note.
 * Each cell shows both kitchens' lines. There is no total price, only what has been delivered so
 * far from the week's weighings (AC9).
 */
export function OrderPage({
  api = defaultOrdersApi,
  cropsApi = defaultCropsApi,
  containersApi = defaultContainersApi,
  customersApi = defaultCustomersApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const isPhone = useIsPhone()
  const current = useMemo<Day>(() => (today ? parseIsoDay(today) : localToday()), [today])
  const currentWeek = useMemo(() => isoWeekOf(current), [current])
  const [shown, setShown] = useState<ShownWeek>(currentWeek)
  const [master, setMaster] = useState<MasterData | null>(null)
  const [week, setWeek] = useState<OrderWeek | null>(null)
  const [loadFailure, setLoadFailure] = useState<OrdersFailure | null>(null)
  const [chosenDay, setChosenDay] = useState<string | null>(null)
  const [openCell, setOpenCell] = useState<OpenCell | null>(null)
  const [noteOf, setNoteOf] = useState<OrderCrop | null>(null)

  const failed = useCallback(
    (reason: OrdersFailure) => {
      if (reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(reason)
    },
    [sessionEnded],
  )

  useEffect(() => {
    let cancelled = false
    // Archived crops and customers too: a week may show lines for things no longer in use.
    Promise.all([
      cropsApi.listCrops(true),
      cropsApi.listCategories(),
      containersApi.list(),
      customersApi.list(true),
    ]).then(([crops, categories, containers, customers]) => {
      if (cancelled) return
      if (crops.ok && categories.ok && containers.ok && customers.ok) {
        setMaster({
          crops: new Map(crops.value.map((crop) => [crop.id, crop])),
          categories: categories.value,
          containers: new Map(containers.value.map((container) => [container.id, container])),
          customers: new Map(customers.value.map((customer) => [customer.id, customer])),
        })
        return
      }
      const failure = [crops, categories, containers, customers].find((result) => !result.ok)
      // The lists never answer 409, so a name conflict cannot occur here.
      if (failure && !failure.ok && failure.reason !== 'name-taken') failed(failure.reason)
    })
    return () => {
      cancelled = true
    }
  }, [cropsApi, containersApi, customersApi, failed])

  // The week on screen, for answers that arrive after the kitchen has gone to another week.
  const shownNow = useRef(shown)
  useEffect(() => {
    shownNow.current = shown
  }, [shown])

  const loadWeek = useCallback(
    async (wanted: ShownWeek) => {
      const result = await api.week(wanted.weekYear, wanted.week)
      if (wanted.weekYear !== shownNow.current.weekYear || wanted.week !== shownNow.current.week) {
        return
      }
      if (result.ok) {
        setWeek(result.value)
        setLoadFailure(null)
      } else failed(result.reason)
    },
    [api, failed],
  )

  useEffect(() => {
    let cancelled = false
    api.week(shown.weekYear, shown.week).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setWeek(result.value)
        setLoadFailure(null)
      } else failed(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, shown, failed])

  function showWeek(next: ShownWeek) {
    setShown(next)
    setWeek(null)
    setChosenDay(null)
    setOpenCell(null)
  }

  const previous = shiftWeek(shown.weekYear, shown.week, -1)
  const next = shiftWeek(shown.weekYear, shown.week, 1)
  const dates = weekDatesLabel(shown.weekYear, shown.week, current)
  const shownWeek =
    week && week.isoYear === shown.weekYear && week.isoWeek === shown.week ? week : null
  const notLinked = loadFailure === 'forbidden'
  const ownCustomer = shownWeek && master ? master.customers.get(shownWeek.customerId) : undefined

  const groups = useMemo(
    () => (shownWeek && master ? groupByCategory(shownWeek.crops, master) : []),
    [shownWeek, master],
  )
  const others = useMemo(
    () =>
      shownWeek && master ? otherCustomers(shownWeek.crops, shownWeek.customerId, master) : [],
    [shownWeek, master],
  )

  const toHarvest = useMemo(
    () =>
      shownWeek
        ? toHarvestByDay(
            shownWeek.crops,
            shownWeek.days.map((day) => day.date),
          )
        : new Map<string, number>(),
    [shownWeek],
  )

  const openCrop = openCell
    ? shownWeek?.crops.find((crop) => crop.itemId === openCell.itemId)
    : undefined

  function saved(row: OrderCrop) {
    if (!openCell || !shownWeek || !master) return
    setWeek({
      ...shownWeek,
      crops: shownWeek.crops.map((crop) => (crop.itemId === row.itemId ? row : crop)),
    })
    const own = cellLines(row, openCell.date, shownWeek.customerId).own
    const name = nameOf(row, master)
    const day = dayInSentence(openCell.date, current)
    showToast(
      own.length > 0
        ? `${name} til ${day} er gemt`
        : `${name} til ${day} er fjernet fra bestillingen`,
    )
    setOpenCell(null)
  }

  function saveFailed(reason: OrdersFailure) {
    if (reason === 'session-ended') sessionEnded('session-ended')
    // The day closed, the crop changed or the link to the customer did: show the week as it is now.
    else if (reason !== 'unavailable' && reason !== 'invalid') void loadWeek(shown)
  }

  return (
    <main className="app-page app-order-page">
      <PageHeader
        title="Bestilling"
        context={
          isPhone ? (
            <WeekContext week={weekLabel(shown.week)} dates={dates} />
          ) : (
            <span className="hv-period" role="group" aria-label="Uge">
              <IconButton
                quiet
                icon={ChevronLeft}
                aria-label={`Vis uge ${previous.week}`}
                onClick={() => showWeek(previous)}
              />
              <span className="hv-period-label" aria-live="polite">
                {weekLabel(shown.week)} <span>{dates}</span>
              </span>
              <IconButton
                quiet
                icon={ChevronRight}
                aria-label={`Vis uge ${next.week}`}
                onClick={() => showWeek(next)}
              />
            </span>
          )
        }
        actions={ownCustomer && <CustomerTag customer={ownCustomer} />}
        controls={
          isPhone && (
            <>
              <Button
                icon={ChevronLeft}
                aria-label={`Vis uge ${previous.week}`}
                onClick={() => showWeek(previous)}
              >
                {weekLabel(previous.week)}
              </Button>
              <span className="hv-pagehead-row-end">
                <Button aria-label={`Vis uge ${next.week}`} onClick={() => showWeek(next)}>
                  {weekLabel(next.week)}
                  <Icon icon={ChevronRight} />
                </Button>
              </span>
            </>
          )
        }
      />

      {notLinked ? (
        <EmptyState icon={UserX} title="Du er ikke knyttet til et køkken">
          Kontakt en administrator.
        </EmptyState>
      ) : (
        <>
          <div className="app-page-body">
            {shownWeek?.closed && shownWeek.hasPlan && (
              <Banner tone="info" icon={Lock}>
                Uge {shownWeek.isoWeek} er afsluttet og kan ikke ændres.
              </Banner>
            )}
            {loadFailure && (
              <FailureBanner offline={loadFailure === 'unavailable'}>
                {loadFailureText[loadFailure]}
              </FailureBanner>
            )}
            {(!shownWeek || !master) && !loadFailure && <Loading text="Henter bestillingen …" />}
          </div>

          {shownWeek && master && !shownWeek.hasPlan && (
            <NoPlan
              week={shown.week}
              currentWeek={currentWeek.week}
              after={isAfter(shown, currentWeek)}
              onCurrentWeek={() => showWeek(currentWeek)}
            />
          )}

          {shownWeek && master && shownWeek.hasPlan && (
            <>
              {isPhone ? (
                <OrderDayList
                  days={shownWeek.days}
                  day={dayShown(shownWeek.days, chosenDay, current)}
                  current={current}
                  groups={groups}
                  toHarvest={toHarvest}
                  others={others}
                  ownCustomerId={shownWeek.customerId}
                  master={master}
                  onDay={setChosenDay}
                  onOpen={(crop, date) => setOpenCell({ itemId: crop.itemId, date })}
                  onNote={setNoteOf}
                />
              ) : (
                <div className="app-order-card">
                  <OrderGrid
                    days={shownWeek.days}
                    groups={groups}
                    toHarvest={toHarvest}
                    ownCustomerId={shownWeek.customerId}
                    master={master}
                    current={current}
                    chosen={openCell}
                    onOpen={(crop, date) => setOpenCell({ itemId: crop.itemId, date })}
                    onNote={setNoteOf}
                  />
                </div>
              )}
              <footer className="app-order-foot">
                {!isPhone && (
                  <span className="app-order-legend">
                    <span className="app-order-legend-item">
                      <b>2 × kasse</b> jeres bestilling
                    </span>
                    {others.map((customer) => (
                      <span key={customer.id} className="app-order-legend-item">
                        <CustomerLetter customer={customer} />
                        <span aria-hidden="true">2 × kasse: {customer.name}</span>
                      </span>
                    ))}
                    <span className="app-order-legend-item">
                      <span className="hv-busy-track app-order-legend-bar" aria-hidden="true">
                        <span className="hv-busy-bar" />
                      </span>
                      at høste: afgrøder pr. køkken den dag. {BUSY_FROM} eller flere er en travl
                      dag.
                    </span>
                  </span>
                )}
                <span className="app-order-delivered">
                  Leveret indtil nu: <b>{amountLabel(shownWeek.deliveredSoFar)}</b> ekskl. moms
                </span>
              </footer>
            </>
          )}
        </>
      )}

      <Presence>
        {openCell && openCrop && shownWeek && master && (
          <CellEditor
            key={`${openCell.itemId}-${openCell.date}`}
            crop={openCrop}
            cropName={nameOf(openCrop, master)}
            cropContainerIds={master.crops.get(openCrop.cropId)?.containerIds ?? []}
            day={openCell.date}
            current={current}
            ownLines={cellLines(openCrop, openCell.date, shownWeek.customerId).own}
            containers={master.containers}
            api={api}
            onSaved={saved}
            onFailed={saveFailed}
            onClose={() => setOpenCell(null)}
          />
        )}
      </Presence>
      <Presence>
        {noteOf && master && (
          <Sheet title={nameOf(noteOf, master)} onClose={() => setNoteOf(null)}>
            <p className="app-order-note">{noteOf.note}</p>
          </Sheet>
        )}
      </Presence>
    </main>
  )
}

interface NoPlanProps {
  week: number
  currentWeek: number
  /** The shown week is after the current one, so the kitchen can still change this week's order. */
  after: boolean
  onCurrentWeek(): void
}

/** A week the gardeners have not planned: nothing can be ordered yet. */
function NoPlan({ week, currentWeek, after, onCurrentWeek }: NoPlanProps) {
  const isCurrent = week === currentWeek
  return (
    <div className="app-order-card">
      <EmptyState
        icon={CalendarClock}
        title={`Ingen plan for uge ${week} endnu`}
        action={
          !isCurrent && (
            <Button icon={after ? ChevronLeft : undefined} onClick={onCurrentWeek}>
              Gå til uge {currentWeek}
              {!after && <Icon icon={ChevronRight} />}
            </Button>
          )
        }
      >
        Gartnerne lægger planen for ugen, før I kan bestille.
        {after && ` I kan stadig rette bestillingen til uge ${currentWeek}.`}
      </EmptyState>
    </div>
  )
}

function isAfter(a: ShownWeek, b: ShownWeek): boolean {
  return a.weekYear > b.weekYear || (a.weekYear === b.weekYear && a.week > b.week)
}

/** The chosen day, else today if it is in the week, else the first open day, else Monday. */
function dayShown(days: readonly OrderDay[], chosen: string | null, current: Day): OrderDay {
  const iso = isoDay(current)
  return (
    days.find((day) => day.date === chosen) ??
    days.find((day) => day.date === iso) ??
    days.find((day) => day.open) ??
    days[0]
  )
}
