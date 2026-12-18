import { ChevronLeft, ChevronRight, Tag } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { cropLabel } from '../crops/cropText'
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
import { DeliveryDays } from '../deliveryfees/DeliveryDays'
import {
  deliveryFeesApi as defaultDeliveryFeesApi,
  type DeliveryFeesApi,
} from '../deliveryfees/deliveryFeesApi'
import { amountLabel } from '../orders/orderText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import { OverviewTabs } from '../overview/OverviewTabs'
import {
  overviewApi as defaultOverviewApi,
  type CustomerTotals,
  type OverviewApi,
} from '../overview/overviewApi'
import { cropsFailureText, kgLabel, totalsFailureText } from '../overview/overviewText'
import { MissingPrices } from '../prices/MissingPrices'
import { todayIso } from '../prices/priceText'
import { pricesApi as defaultPricesApi, type PricesApi } from '../prices/pricesApi'
import type { CustomerPricesApi } from '../prices/customerPricesApi'
import { statementRows } from '../statements/statementRows'
import {
  statementsApi as defaultStatementsApi,
  type MonthlyStatement,
  type StatementFailure,
  type StatementsApi,
} from '../statements/statementsApi'
import {
  amountCell,
  isBefore,
  isoMonth,
  monthDays,
  priceCell,
  shiftMonth,
  statementFailureText,
  statementTitle,
  type StatementMonth,
} from '../statements/statementText'
import { FailureBanner } from '../ui/Banner'
import { CustomerDisc } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { IconButton } from '../ui/IconButton'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import { dayInSentence, statementMonthLabel } from '../weeks/dateText'
import { parseIsoDay } from '../weeks/weeks'
import { weighingsApi as defaultWeighingsApi, type WeighingsApi } from '../weighing/weighingsApi'

interface Props {
  /** Replaced in tests. */
  api?: StatementsApi
  overviewApi?: OverviewApi
  weighingsApi?: WeighingsApi
  pricesApi?: PricesApi
  /** Replaced in tests. */
  customerPricesApi?: CustomerPricesApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  deliveryFeesApi?: DeliveryFeesApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

type Failure = Exclude<CommonFailure, 'session-ended'>

/**
 * Månedsopgørelse for administrators (US-MO-01): one customer's month with one line per crop and
 * price, kg, price per kg and amount, and the total, the basis for the monthly invoice. The farm's
 * name and organic certification number stand in its head (AC6). Weighings missing a price are a
 * line of their own and get their price, or are marked free, here with the same panel as on Priser
 * (AC5). The customers are those of Overblik for the month (US-OV-01): the ones that are not
 * invoiced are greyed out with «Faktureres ikke» and have no statement (AC2), and an archived
 * customer is only there with weighings in the month. The API only answers administrators.
 *
 * For a customer that can be charged a delivery fee (US-PR-07), «Leveringsdage» lists the days with
 * weighings with a checkbox each, and the days with the fee are lines of their own under «Levering»
 * in the table, counted in the total (US-MO-01 AC7).
 */
export function MonthlyStatementPage({
  api = defaultStatementsApi,
  overviewApi = defaultOverviewApi,
  weighingsApi = defaultWeighingsApi,
  pricesApi = defaultPricesApi,
  customerPricesApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  deliveryFeesApi = defaultDeliveryFeesApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const current = useMemo(() => parseIsoDay(today ?? todayIso()), [today])
  const thisMonth: StatementMonth = { year: current.year, month: current.month }
  // The month to invoice is usually the one that has just ended, as on the board.
  const [month, setMonth] = useState<StatementMonth>(() => shiftMonth(thisMonth, -1))
  const [chosenId, setChosenId] = useState<string | null>(null)
  const [monthCustomers, setMonthCustomers] = useState<{
    month: string
    customers: CustomerTotals[]
  } | null>(null)
  const [customersFailure, setCustomersFailure] = useState<Failure | null>(null)
  // The tag's colour is the customer's own (US-MD-07).
  const [colours, setColours] = useState<Map<string, Customer> | null>(null)
  const [master, setMaster] = useState<{
    crops: Map<string, Crop>
    categories: Category[]
  } | null>(null)
  const [masterFailure, setMasterFailure] = useState<Failure | null>(null)
  const [statement, setStatement] = useState<MonthlyStatement | null>(null)
  const [statementFailure, setStatementFailure] = useState<Exclude<
    StatementFailure,
    'session-ended'
  > | null>(null)
  const [reloads, setReloads] = useState(0)

  const monthKey = isoMonth(month)
  const days = useMemo(() => monthDays(month), [month])

  useEffect(() => {
    let cancelled = false
    void overviewApi.totals(days.from, days.to).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setMonthCustomers({ month: monthKey, customers: result.value.customers })
        setCustomersFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setCustomersFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [overviewApi, sessionEnded, days, monthKey])

  useEffect(() => {
    let cancelled = false
    void customersApi.list(true).then((result) => {
      if (cancelled) return
      if (result.ok) setColours(new Map(result.value.map((customer) => [customer.id, customer])))
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      // Without the colours the tags are neutral, and no customer is known to be active.
      else setColours(new Map())
    })
    return () => {
      cancelled = true
    }
  }, [customersApi, sessionEnded])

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

  const customers = monthCustomers?.month === monthKey ? monthCustomers.customers : null
  // The chosen customer while it is in the month's list and invoiced, else the first active
  // invoiced one, else an archived one with weighings in the month.
  // Waits for the customer list, so an archived customer is not chosen and shown for a moment.
  const invoiced = (colours && customers?.filter((customer) => customer.invoiced)) || []
  const chosen =
    invoiced.find((customer) => customer.customerId === chosenId) ??
    invoiced.find((customer) => colours?.get(customer.customerId)?.archived === false) ??
    invoiced[0] ??
    null
  const chosenCustomerId = chosen?.customerId ?? null

  useEffect(() => {
    if (chosenCustomerId === null) return
    let cancelled = false
    void api.statement(chosenCustomerId, monthKey).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setStatement(result.value)
        setStatementFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setStatementFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded, chosenCustomerId, monthKey, reloads])

  // The statement on screen belongs to the customer and month that are chosen. Older ones are not shown.
  const shown =
    statement && statement.customerId === chosenCustomerId && statement.month === monthKey
      ? statement
      : null
  const rows = useMemo(
    () => (shown && master ? statementRows(shown.lines, master.crops, master.categories) : null),
    [shown, master],
  )
  // Dates on the statement are written as on a document of that month (docs/design/ui-text.md).
  const statementDay = { year: month.year, month: month.month, day: 1 }
  const chosenCustomer = chosenCustomerId ? colours?.get(chosenCustomerId) : undefined
  const chosenChargeable = Boolean(chosenCustomer?.invoiced && chosenCustomer.deliveryFeeApplies)
  const failure = customersFailure ?? statementFailure
  const failureText = customersFailure
    ? totalsFailureText[customersFailure]
    : statementFailure
      ? statementFailureText[statementFailure]
      : null

  return (
    <main className="app-page">
      <PageHeader title="Overblik" />
      <OverviewTabs />
      <div className="app-page-body app-overview app-statement">
        <section className="app-statement-doc" aria-label="Månedsopgørelse">
          {failure && failureText && (
            <FailureBanner offline={failure === 'unavailable'}>{failureText}</FailureBanner>
          )}
          {customers && colours && !chosen && (
            <EmptyState title="Ingen kunder at fakturere">
              Opret en kunde, der faktureres, under Indstillinger, Kunder.
            </EmptyState>
          )}
          {chosen && !shown && !failure && <Loading text="Henter månedsopgørelsen …" rows={0} />}
          {shown && (
            <>
              <header className="app-statement-head">
                <div>
                  <h2 className="app-statement-title">
                    {statementTitle(shown.customerName, month)}
                  </h2>
                  <p className="app-statement-sub">Månedsopgørelse, priser ekskl. moms</p>
                </div>
                <div className="app-statement-farm">
                  <p className="app-statement-farm-name">{shown.organisationName}</p>
                  <OrganicCertNumber
                    number={shown.organicCertNumber}
                    className="app-statement-cert"
                  />
                </div>
              </header>
              <MissingPrices
                weighingsApi={weighingsApi}
                pricesApi={pricesApi}
                customerPricesApi={customerPricesApi}
                cropsApi={cropsApi}
                customersApi={customersApi}
                current={current}
                reloadKey={reloads}
                period={days}
                customerId={shown.customerId}
                onPricesChanged={() => setReloads((count) => count + 1)}
              />
              {masterFailure && (
                <FailureBanner offline={masterFailure === 'unavailable'}>
                  {cropsFailureText[masterFailure]}
                </FailureBanner>
              )}
              {shown.lines.length === 0 && (
                <EmptyState title="Ingen vejninger i måneden">
                  {shown.customerName} har ingen vejninger i{' '}
                  {statementMonthLabel(month.year, month.month, false)}.
                </EmptyState>
              )}
              {shown.lines.length > 0 && rows && (
                <div className="app-statement-scroll">
                  <table className="hv-table app-statement-table">
                    <thead>
                      <tr>
                        <th scope="col">Afgrøde</th>
                        <th scope="col" className="num">
                          Vægt
                        </th>
                        <th scope="col" className="num">
                          Pris pr. kg
                        </th>
                        <th scope="col" className="num">
                          Beløb
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {rows.map(({ key, crop, line }) => (
                        <tr key={key}>
                          <td>
                            <span className="app-statement-crop">
                              {crop ? cropLabel(crop) : '–'}
                              {line.priceStatus === 'MISSING' && (
                                <StatusBadge tone="warn" icon={Tag}>
                                  Mangler pris
                                </StatusBadge>
                              )}
                            </span>
                          </td>
                          <td className="num">{kgLabel(line.netGrams)}</td>
                          <td className="num">{priceCell(line)}</td>
                          <td className="num">{amountCell(line)}</td>
                        </tr>
                      ))}
                    </tbody>
                    {shown.deliveryFeeLines.length > 0 && (
                      <tbody>
                        <tr className="app-statement-group">
                          <th scope="colgroup" colSpan={4}>
                            Levering
                          </th>
                        </tr>
                        {shown.deliveryFeeLines.map((line) => (
                          <tr key={line.day}>
                            <td>Levering {dayInSentence(line.day, statementDay)}</td>
                            <td className="num">–</td>
                            <td className="num">–</td>
                            <td className="num">{amountLabel(Number(line.amount))}</td>
                          </tr>
                        ))}
                      </tbody>
                    )}
                    <tfoot>
                      <tr>
                        <td>I alt</td>
                        <td className="num">{kgLabel(shown.total.netGrams)}</td>
                        <td />
                        <td className="num">{amountLabel(Number(shown.total.amount))}</td>
                      </tr>
                    </tfoot>
                  </table>
                </div>
              )}
            </>
          )}
        </section>
        <aside className="app-statement-side" aria-label="Vælg kunde og måned">
          <h2 className="app-statement-side-title" id="statement-customer">
            Kunde
          </h2>
          {!customers && !customersFailure && <Loading text="Henter kunderne …" rows={0} />}
          {customers && (
            <div
              className="app-statement-customers"
              role="radiogroup"
              aria-labelledby="statement-customer"
            >
              {customers.map((customer) => {
                const tagged = colours?.get(customer.customerId)
                const selected = customer.customerId === chosenCustomerId
                return (
                  <button
                    key={customer.customerId}
                    type="button"
                    role="radio"
                    aria-checked={selected}
                    disabled={!customer.invoiced}
                    className="app-statement-customer"
                    onClick={() => setChosenId(customer.customerId)}
                  >
                    {tagged ? (
                      <CustomerDisc customer={tagged} />
                    ) : (
                      <span className="hv-cust-letter app-cust-neutral" aria-hidden="true">
                        –
                      </span>
                    )}
                    <span className="app-statement-customer-name">{customer.name}</span>
                    {!customer.invoiced && (
                      <span className="app-statement-customer-note">Faktureres ikke</span>
                    )}
                  </button>
                )
              })}
            </div>
          )}
          <h2 className="app-statement-side-title">Måned</h2>
          <span className="hv-period app-statement-month" role="group" aria-label="Måned">
            <IconButton
              quiet
              icon={ChevronLeft}
              aria-label="Vis forrige måned"
              onClick={() => setMonth((shownMonth) => shiftMonth(shownMonth, -1))}
            />
            <span className="hv-period-label" aria-live="polite">
              {statementMonthLabel(month.year, month.month)}
            </span>
            <IconButton
              quiet
              icon={ChevronRight}
              aria-label="Vis næste måned"
              disabled={!isBefore(month, thisMonth)}
              onClick={() => setMonth((shownMonth) => shiftMonth(shownMonth, 1))}
            />
          </span>
          {shown && chosenChargeable && (
            <DeliveryDays
              api={deliveryFeesApi}
              customerId={shown.customerId}
              year={month.year}
              month={month.month}
              days={shown.deliveryDays}
              onChanged={() => setReloads((count) => count + 1)}
              onSessionEnded={() => sessionEnded('session-ended')}
            />
          )}
        </aside>
      </div>
    </main>
  )
}
