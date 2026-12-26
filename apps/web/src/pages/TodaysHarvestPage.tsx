import { CircleCheck, ClipboardList, Hourglass, MessageSquareText, Sprout } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { paths } from '../auth/startPage'
import { ContainerIcon } from '../containers/ContainerIcon'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { customerLetter } from '../customers/customerText'
import { tagClass } from '../customers/tagColours'
import { todayIso } from '../prices/priceText'
import { useIsPhone } from '../shell/useIsPhone'
import {
  byCustomer,
  loadFailureText,
  markFailureText,
  noOrdersText,
  orderedText,
  type CustomerLines,
} from '../todaysharvest/harvestText'
import {
  todaysHarvestApi as defaultTodaysHarvestApi,
  type HarvestLine,
  type TodaysHarvest,
  type TodaysHarvestApi,
  type TodaysHarvestFailure,
} from '../todaysharvest/todaysHarvestApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { CheckRow } from '../ui/CheckRow'
import { CustomerFilter } from '../ui/CustomerFilter'
import { CustomerDisc, CustomerTag } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { LineHeader } from '../ui/LineHeader'
import { Loading } from '../ui/Loading'
import { DayContext, PageHeader } from '../ui/PageHeader'
import { Progress } from '../ui/Progress'
import { StatusBadge } from '../ui/StatusBadge'
import { dayLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, parseIsoDay } from '../weeks/weeks'

interface Props {
  /** Replaced in tests. */
  api?: TodaysHarvestApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  containersApi?: ContainersApi
  /** Today on the device as an ISO date. Replaced in tests. */
  today?: string
}

interface MasterData {
  crops: Map<string, Crop>
  customers: Customer[]
  containers: Map<string, Container>
}

/** A mark the server did not save, and which way it went. */
interface MarkFailure {
  line: HarvestLine
  harvested: boolean
  reason: Exclude<TodaysHarvestFailure, 'session-ended'>
}

/**
 * Dagens høst (US-DH-01): the kitchens' orders for today, grouped by customer, which the gardener
 * ticks off in the field. A harvested line is what Vejning will weigh (US-VE-04). The mark is shown
 * at once and taken back with a message if the server does not save it. Offline marks come with
 * US-OF-02.
 */
export function TodaysHarvestPage({
  api = defaultTodaysHarvestApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  containersApi = defaultContainersApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const isPhone = useIsPhone()
  const navigate = useNavigate()
  const day = useMemo(() => today ?? todayIso(), [today])
  const current = useMemo(() => parseIsoDay(day), [day])
  const [master, setMaster] = useState<MasterData | null>(null)
  const [harvest, setHarvest] = useState<TodaysHarvest | null>(null)
  const [loadFailure, setLoadFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(
    null,
  )
  const [markFailure, setMarkFailure] = useState<MarkFailure | null>(null)
  const [filter, setFilter] = useState<string | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)

  const load = useCallback(() => api.onDay(day), [api, day])

  useEffect(() => {
    let cancelled = false
    // Archived crops and customers are included: a line ordered before archiving keeps its names.
    Promise.all([
      cropsApi.listCrops(true),
      customersApi.list(true),
      containersApi.list(),
      load(),
    ]).then(([crops, customers, containers, lines]) => {
      if (cancelled) return
      if (crops.ok && customers.ok && containers.ok && lines.ok) {
        setMaster({
          crops: new Map(crops.value.map((crop) => [crop.id, crop])),
          customers: customers.value,
          containers: new Map(containers.value.map((container) => [container.id, container])),
        })
        setHarvest(lines.value)
        return
      }
      const failed = [crops, customers, containers, lines].find((result) => !result.ok)
      const reason = failed && !failed.ok ? failed.reason : null
      if (reason === 'session-ended') sessionEnded('session-ended')
      // The lists never answer 409, so a name conflict cannot occur here.
      else if (reason && reason !== 'name-taken') setLoadFailure(reason)
    })
    return () => {
      cancelled = true
    }
  }, [cropsApi, customersApi, containersApi, load, sessionEnded])

  const groups = useMemo(
    () => (master && harvest ? byCustomer(harvest.lines, master.customers, master.crops) : []),
    [master, harvest],
  )
  const shown = filter ? groups.filter((group) => group.customer.id === filter) : groups
  const allLines = groups.flatMap((group) => group.lines)
  const harvestedCount = allLines.filter((line) => line.harvested).length
  const shownLines = shown.flatMap((group) => group.lines)
  // On an iPad the first line not harvested yet is open until the gardener chooses another. A line
  // hidden by the customer filter is not shown in the panel either.
  const selected =
    shownLines.find((line) => line.id === selectedId) ??
    shownLines.find((line) => !line.harvested) ??
    null

  function replaceLine(line: HarvestLine) {
    setHarvest((earlier) =>
      earlier
        ? {
            ...earlier,
            lines: earlier.lines.map((each) => (each.id === line.id ? line : each)),
          }
        : earlier,
    )
  }

  async function toggle(line: HarvestLine) {
    const harvested = !line.harvested
    // The open line stays open when it, or another line, is marked, so the panel never jumps.
    if (selectedId === null && selected) setSelectedId(selected.id)
    setMarkFailure(null)
    replaceLine({ ...line, harvested })
    const result = await api.setHarvested(line.id, harvested)
    if (result.ok) {
      replaceLine(result.value)
      return
    }
    replaceLine(line)
    if (result.reason === 'session-ended') {
      sessionEnded('session-ended')
      return
    }
    setMarkFailure({ line, harvested, reason: result.reason })
    // A cancelled line is gone from the server, so the list is read again without it.
    if (result.reason === 'not-found') {
      const reloaded = await load()
      if (reloaded.ok) setHarvest(reloaded.value)
    }
  }

  function nameOf(line: HarvestLine) {
    const crop = master?.crops.get(line.cropId)
    return crop ? cropLabel(crop) : '–'
  }

  function customerOf(line: HarvestLine) {
    return master?.customers.find((customer) => customer.id === line.customerId)
  }

  function checkLabel(line: HarvestLine) {
    return `${nameOf(line)} til ${customerOf(line)?.name ?? '–'} høstet`
  }

  const ready = master && harvest
  const empty = ready && allLines.length === 0
  const header = (
    <PageHeader
      title="Dagens høst"
      context={<DayContext day={dayLabel(current)} week={weekLabel(isoWeekOf(current).week)} />}
    />
  )

  const failureBanner = markFailure && master && (
    <FailureBanner offline={markFailure.reason === 'unavailable'}>
      {markFailureText(
        {
          crop: master.crops.get(markFailure.line.cropId),
          customer: customerOf(markFailure.line)?.name ?? '–',
          harvested: markFailure.harvested,
        },
        markFailure.reason,
      )}
    </FailureBanner>
  )

  const filterBar = groups.length > 1 && (
    <CustomerFilter
      customers={groups.map((group) => ({
        id: group.customer.id,
        name: group.customer.name,
        tagColour: group.customer.tagColour,
        count: group.lines.length - group.harvested,
      }))}
      chosen={filter}
      onChoose={setFilter}
      countLabel={(customer) => `${customer.name}, ${customer.count} ikke høstet`}
    />
  )

  function rows(group: CustomerLines) {
    return (
      <ul className="hv-list" key={group.customer.id} aria-label={group.customer.name}>
        <li className="hv-list-group app-harvest-group" role="presentation">
          <span className="app-harvest-group-name">
            <CustomerDisc customer={group.customer} />
            {group.customer.name}
          </span>
          <span>
            {group.harvested} af {group.lines.length}
          </span>
        </li>
        {group.lines.map((line) => (
          <CheckRow
            key={line.id}
            title={nameOf(line)}
            sub={rowSub(line, isPhone)}
            end={master ? orderedText(line, master.containers) : '–'}
            checked={line.harvested}
            checkLabel={checkLabel(line)}
            onToggle={() => void toggle(line)}
            onSelect={isPhone ? undefined : () => setSelectedId(line.id)}
            selected={!isPhone && selected?.id === line.id}
          />
        ))}
      </ul>
    )
  }

  return (
    <main className="app-page">
      {header}
      <div className="app-page-body">
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {loadFailureText[loadFailure]}
          </FailureBanner>
        )}
        {!ready && !loadFailure && <Loading text="Henter dagens høst …" />}
        {failureBanner}
        {ready && isPhone && !empty && (
          <>
            <Progress label="Høstet i dag" done={harvestedCount} total={allLines.length}>
              <b>
                {harvestedCount} af {allLines.length} høstet
              </b>
            </Progress>
            {filterBar}
          </>
        )}
      </div>

      {empty && (
        <div className="app-harvest-empty">
          <EmptyState
            icon={ClipboardList}
            title="Ingen bestillinger i dag"
            action={
              !isPhone && (
                <Button icon={Sprout} onClick={() => navigate(paths.harvestPlan)}>
                  Gå til Høstliste
                </Button>
              )
            }
          >
            {noOrdersText(current, harvest.nextDayWithLines, current)}
          </EmptyState>
        </div>
      )}

      {ready && !empty && isPhone && (
        <section className="app-harvest-phone" aria-label="Bestillinger i dag">
          {shown.map(rows)}
        </section>
      )}

      {ready && !empty && !isPhone && (
        <div className="app-harvest">
          <section className="app-split-list" aria-label="Bestillinger i dag">
            {filterBar && <div className="app-list-top">{filterBar}</div>}
            {shown.map(rows)}
          </section>
          {selected ? (
            <LineDetail
              line={selected}
              crop={master.crops.get(selected.cropId)}
              customer={customerOf(selected)}
              container={master.containers.get(selected.containerId)}
              ordered={orderedText(selected, master.containers)}
            />
          ) : (
            <p className="app-split-hint">Alt er høstet. Det høstede vejes under Vejning.</p>
          )}
          <section className="app-harvest-today" aria-labelledby="harvest-today-title">
            <h2 id="harvest-today-title">I dag</h2>
            <p className="app-harvest-total">
              <span>{harvestedCount}</span> af {allLines.length} linjer høstet
            </p>
            {groups.map((group) => (
              <Progress
                key={group.customer.id}
                label={`Høstet til ${group.customer.name}`}
                done={group.harvested}
                total={group.lines.length}
              >
                <span className="hv-progress-meta">
                  <CustomerTag customer={group.customer} />
                  <span>
                    {group.harvested} af {group.lines.length}
                  </span>
                </span>
              </Progress>
            ))}
            {selected && (
              <Button
                variant="primary"
                block
                className="hv-btn-save"
                onClick={() => void toggle(selected)}
              >
                <span className="app-harvest-mark-text">
                  {selected.harvested ? 'Markér som ikke høstet' : 'Markér som høstet'}
                </span>
                <MarkCustomer customer={customerOf(selected)} />
              </Button>
            )}
          </section>
        </div>
      )}
    </main>
  )
}

/**
 * The customer on the mark button, as on the save button in Vejning (CustomerTag). The name is
 * shortened with "…" when the button text needs the room.
 */
function MarkCustomer({ customer }: { customer: Customer | undefined }) {
  const name = customer?.name ?? '–'
  const colour = customer ? tagClass(customer.tagColour) : 'app-cust-neutral'
  return (
    <span className={`hv-cust ${colour} app-harvest-mark-cust`}>
      <span className="hv-cust-letter" aria-hidden="true">
        {customerLetter(name)}
      </span>
      <span className="app-cust-name">{name}</span>
    </span>
  )
}

/** Line 2 of a row: «Høstet» as a badge, or the kitchen's note on a phone, or «Ikke høstet». */
function rowSub(line: HarvestLine, isPhone: boolean) {
  if (line.harvested) {
    return (
      <StatusBadge tone="ok" icon={CircleCheck}>
        Høstet
      </StatusBadge>
    )
  }
  if (isPhone && line.note) {
    return (
      <span className="hv-row-sub app-harvest-note">
        <Icon icon={MessageSquareText} />
        <span>{line.note}</span>
      </span>
    )
  }
  return 'Ikke høstet'
}

interface DetailProps {
  line: HarvestLine
  crop: Crop | undefined
  customer: Customer | undefined
  container: Container | undefined
  ordered: string
}

/** The chosen line on an iPad: what to harvest for whom, in which container, and the note. */
function LineDetail({ line, crop, customer, container, ordered }: DetailProps) {
  const name = customer?.name ?? '–'
  return (
    <section className="app-harvest-detail" aria-label="Valgt bestilling">
      <LineHeader
        title={crop ? cropLabel(crop) : '–'}
        context={`Til ${name}, bestilt ${ordered}`}
        letter={customerLetter(name)}
        colour={customer?.tagColour}
      />
      {line.planStatus === 'LAST_TIME' && (
        <Banner tone="warn" icon={Hourglass}>
          Sidste gang i sæsonen.
        </Banner>
      )}
      <div className="app-harvest-container">
        {container && <ContainerIcon icon={container.icon} />}
        <p className="app-harvest-ordered">{ordered}</p>
        <p className="hv-row-sub">{line.harvested ? 'Høstet' : 'Ikke høstet'}</p>
      </div>
      {line.note && (
        <div className="app-harvest-note-box">
          <Icon icon={MessageSquareText} />
          <div>
            <b>Note fra {name}</b>
            <p>{line.note}</p>
          </div>
        </div>
      )}
    </section>
  )
}
