import { ChevronLeft, ChevronRight } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
} from '../crops/cropsApi'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { amountLabel } from '../orders/orderText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  organisationApi as defaultOrganisationApi,
  type OrganisationApi,
} from '../organisation/organisationApi'
import { CropTotalsTable } from '../overview/CropTotalsTable'
import { OverviewTabs } from '../overview/OverviewTabs'
import {
  overviewApi as defaultOverviewApi,
  type CropTotals,
  type OverviewApi,
  type OverviewTotals,
} from '../overview/overviewApi'
import {
  chosenPeriodError,
  cropsFailureText,
  kgText,
  periodNoun,
  periodText,
  totalsFailureText,
} from '../overview/overviewText'
import {
  chosenPeriod,
  includesDay,
  periodContaining,
  shiftPeriod,
  type Period,
  type PeriodKind,
} from '../overview/periods'
import { MissingPrices } from '../prices/MissingPrices'
import { todayIso } from '../prices/priceText'
import { pricesApi as defaultPricesApi, type PricesApi } from '../prices/pricesApi'
import type { CustomerPricesApi } from '../prices/customerPricesApi'
import { FailureBanner } from '../ui/Banner'
import { CustomerTag } from '../ui/CustomerTag'
import { Field } from '../ui/Field'
import { IconButton } from '../ui/IconButton'
import { KpiTile } from '../ui/KpiTile'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { SegmentedControl, type Segment } from '../ui/SegmentedControl'
import { isoDay, parseIsoDay, type Day } from '../weeks/weeks'
import { weighingsApi as defaultWeighingsApi, type WeighingsApi } from '../weighing/weighingsApi'

interface Props {
  /** Replaced in tests. */
  api?: OverviewApi
  weighingsApi?: WeighingsApi
  pricesApi?: PricesApi
  /** Replaced in tests. */
  customerPricesApi?: CustomerPricesApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  organisationApi?: OrganisationApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

const segments: readonly Segment<PeriodKind>[] = [
  { value: 'week', label: 'Uge' },
  { value: 'month', label: 'Måned' },
  { value: 'year', label: 'År' },
  { value: 'chosen', label: 'Periode' },
]

/**
 * Overblik for administrators (US-OV-01): kg and kr. per customer and in total for a week, a month,
 * a year or any period. The customers that are invoiced come first and the farm shop after them,
 * marked «faktureres ikke» (AC4). Weighings missing a price count in kg but not in kr., and their
 * price is set or they are marked free here with the same panel as on Priser (AC7). Under the
 * cards, the same period per crop with search and category filter (US-OV-02), and the farm's
 * organic certification number under the page header. The API only answers administrators.
 */
export function OverviewPage({
  api = defaultOverviewApi,
  weighingsApi = defaultWeighingsApi,
  pricesApi = defaultPricesApi,
  customerPricesApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  organisationApi = defaultOrganisationApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const current = useMemo(() => parseIsoDay(today ?? todayIso()), [today])
  const [kind, setKind] = useState<PeriodKind>('month')
  const [shown, setShown] = useState<Period>(() => periodContaining('month', current))
  const [chosenFrom, setChosenFrom] = useState(() => isoDay({ ...current, day: 1 }))
  const [chosenTo, setChosenTo] = useState(() => isoDay(current))
  const [totals, setTotals] = useState<OverviewTotals | null>(null)
  const [failure, setFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(null)
  const [reloads, setReloads] = useState(0)
  // The totals name each customer, and the tag's colour is the customer's own (US-MD-07).
  const [customers, setCustomers] = useState<Map<string, Customer> | null>(null)
  const [customersFailure, setCustomersFailure] = useState<typeof failure>(null)
  const [cropTotals, setCropTotals] = useState<CropTotals | null>(null)
  // Archived crops too: an old period may have weighings of crops that are no longer grown.
  const [master, setMaster] = useState<{
    crops: Map<string, Crop>
    categories: Category[]
  } | null>(null)
  const [masterFailure, setMasterFailure] = useState<typeof failure>(null)
  const [certNumber, setCertNumber] = useState<string | undefined>(undefined)

  const chosen = useMemo(
    () => chosenPeriod(dayOrNull(chosenFrom), dayOrNull(chosenTo)),
    [chosenFrom, chosenTo],
  )
  const period: Period | null = kind === 'chosen' ? (chosen.ok ? chosen.period : null) : shown
  const from = period ? isoDay(period.from) : null
  const to = period ? isoDay(period.to) : null

  const show = useCallback(
    (result: Awaited<ReturnType<OverviewApi['totals']>>) => {
      if (result.ok) {
        setTotals(result.value)
        setFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setFailure(result.reason)
    },
    [sessionEnded],
  )

  useEffect(() => {
    if (from === null || to === null) return
    let cancelled = false
    void api.totals(from, to).then((result) => {
      if (!cancelled) show(result)
    })
    // The table is asked for together with the cards, so both show the same period.
    void api.crops(from, to).then((result) => {
      if (cancelled) return
      if (result.ok) setCropTotals(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, show, sessionEnded, from, to, reloads])

  useEffect(() => {
    let cancelled = false
    void Promise.all([cropsApi.listCrops(true), cropsApi.listCategories()]).then(
      ([cropsResult, categoriesResult]) => {
        if (cancelled) return
        if (cropsResult.ok && categoriesResult.ok) {
          setMaster({
            crops: new Map(cropsResult.value.map((crop) => [crop.id, crop])),
            categories: categoriesResult.value,
          })
          return
        }
        const failed = !cropsResult.ok
          ? cropsResult
          : !categoriesResult.ok
            ? categoriesResult
            : null
        // The lists never answer 409, so a name conflict cannot occur here.
        if (!failed || failed.reason === 'name-taken') return
        if (failed.reason === 'session-ended') sessionEnded('session-ended')
        else setMasterFailure(failed.reason)
      },
    )
    return () => {
      cancelled = true
    }
  }, [cropsApi, sessionEnded])

  useEffect(() => {
    let cancelled = false
    // The number only labels the page. Without it the totals still work, so a failed read is quiet.
    void organisationApi.own().then((result) => {
      if (!cancelled && result.ok) setCertNumber(result.value.organicCertNumber)
    })
    return () => {
      cancelled = true
    }
  }, [organisationApi])

  useEffect(() => {
    let cancelled = false
    void customersApi.list(true).then((result) => {
      if (cancelled) return
      if (result.ok) setCustomers(new Map(result.value.map((customer) => [customer.id, customer])))
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setCustomersFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [customersApi, sessionEnded])

  function choose(next: PeriodKind) {
    setKind(next)
    if (next !== 'chosen') setShown(periodContaining(next, current))
  }

  const shownText = kind === 'chosen' ? null : periodText(shown, current)
  const isRunning = kind !== 'chosen' && includesDay(shown, current)
  // The totals on screen belong to the period that is asked for. Older ones are not shown.
  const shownFailure = failure ?? customersFailure
  const shownTotals =
    customers && totals && totals.from === from && totals.to === to ? totals : null
  const shownCrops =
    shownTotals && cropTotals && cropTotals.from === from && cropTotals.to === to
      ? cropTotals
      : null

  return (
    <main className="app-page">
      <PageHeader title="Overblik" />
      <OrganicCertNumber number={certNumber} className="app-pagehead-cert" />
      <OverviewTabs />
      <div className="app-page-body app-overview">
        <div className="app-overview-bar">
          <SegmentedControl label="Periode" segments={segments} value={kind} onChange={choose} />
          {kind !== 'chosen' && shownText && (
            <span className="hv-period" role="group" aria-label="Periode">
              <IconButton
                quiet
                icon={ChevronLeft}
                aria-label={`Vis forrige ${periodNoun[kind]}`}
                onClick={() => setShown(shiftPeriod(shown, -1))}
              />
              <span className="hv-period-label" aria-live="polite">
                {shownText.title} {shownText.dates && <span>{shownText.dates}</span>}
              </span>
              <IconButton
                quiet
                icon={ChevronRight}
                aria-label={`Vis næste ${periodNoun[kind]}`}
                disabled={isRunning}
                onClick={() => setShown(shiftPeriod(shown, 1))}
              />
            </span>
          )}
          {kind === 'chosen' && (
            <div className="app-overview-dates">
              <Field
                label="Fra"
                type="date"
                value={chosenFrom}
                onChange={(event) => setChosenFrom(event.target.value)}
                error={
                  !chosen.ok && chosen.field === 'from' ? chosenPeriodError(chosen, current) : null
                }
              />
              <Field
                label="Til"
                type="date"
                value={chosenTo}
                min={chosenFrom || undefined}
                onChange={(event) => setChosenTo(event.target.value)}
                error={
                  !chosen.ok && chosen.field === 'to' ? chosenPeriodError(chosen, current) : null
                }
              />
            </div>
          )}
        </div>
        {from !== null && to !== null && (
          <MissingPrices
            weighingsApi={weighingsApi}
            pricesApi={pricesApi}
            customerPricesApi={customerPricesApi}
            cropsApi={cropsApi}
            customersApi={customersApi}
            current={current}
            reloadKey={reloads}
            period={{ from, to }}
            onPricesChanged={() => setReloads((count) => count + 1)}
          />
        )}
        {shownFailure && (
          <FailureBanner offline={shownFailure === 'unavailable'}>
            {totalsFailureText[shownFailure]}
          </FailureBanner>
        )}
        {period && !shownTotals && !shownFailure && <Loading text="Henter tallene …" rows={0} />}
        {period && shownTotals && (
          <section className="hv-kpis" aria-label="Høstet og solgt i perioden">
            {shownTotals.customers.map((line) => (
              <KpiTile
                key={line.customerId}
                label={<CustomerTag customer={customers?.get(line.customerId) ?? line} />}
                value={amountLabel(Number(line.totals.amount))}
                sub={kgText(line.totals, line.invoiced)}
              />
            ))}
            <KpiTile
              tone="primary"
              label="I alt"
              value={amountLabel(Number(shownTotals.total.amount))}
              sub={kgText(shownTotals.total)}
            />
          </section>
        )}
        {period && shownTotals && masterFailure && (
          <FailureBanner offline={masterFailure === 'unavailable'}>
            {cropsFailureText[masterFailure]}
          </FailureBanner>
        )}
        {period && shownTotals && shownCrops && master && (
          <CropTotalsTable
            lines={shownCrops.crops}
            crops={master.crops}
            categories={master.categories}
            customers={shownTotals.customers.map((line) => ({
              customerId: line.customerId,
              name: line.name,
              tagColour: customers?.get(line.customerId)?.tagColour,
            }))}
          />
        )}
      </div>
    </main>
  )
}

/** A day typed in a date field, which is empty while the user has not chosen one. */
function dayOrNull(text: string): Day | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? parseIsoDay(text) : null
}
