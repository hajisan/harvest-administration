import { ChevronLeft, ChevronRight, Plus, Printer, Tag } from 'lucide-react'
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
import { useDocumentTitle } from '../print/useDocumentTitle'
import { statementFileTitle } from '../statements/statementPrint'
import { statementRows } from '../statements/statementRows'
import { StatementPrintout } from '../statements/StatementPrintout'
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
import { DeleteUnweighedLineSheet } from '../unweighedlines/DeleteUnweighedLineSheet'
import {
  unweighedLinesApi as defaultUnweighedLinesApi,
  type UnweighedLinesApi,
} from '../unweighedlines/unweighedLinesApi'
import {
  UnweighedLineSheet,
  type SaveProblem,
  type UnweighedLineValues,
} from '../unweighedlines/UnweighedLineSheet'
import {
  quantityAndPrice,
  sourceText,
  unweighedLineFailureText,
} from '../unweighedlines/unweighedLineText'
import { newEntryKey } from '../weighing/entryKey'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Icon } from '../ui/Icon'
import { CustomerDisc } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { IconButton } from '../ui/IconButton'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { StatusBadge } from '../ui/StatusBadge'
import { useToast } from '../ui/toastContext'
import { dayInSentence, dayLabel, statementMonthLabel } from '../weeks/dateText'
import { parseIsoDay } from '../weeks/weeks'
import { weighingsApi as defaultWeighingsApi, type WeighingsApi } from '../weighing/weighingsApi'
import { Presence } from '../ui/Presence'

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
  unweighedLinesApi?: UnweighedLinesApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

type Failure = Exclude<CommonFailure, 'session-ended'>

type StatementUnweighedLine = MonthlyStatement['unweighedLines'][number]

/** The sheet for a line without a weighing: a new one with its key, or one to change. */
type LineSheet =
  { key: string; line?: undefined } | { key?: undefined; line: StatementUnweighedLine }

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
 *
 * Lines without a weighing are under «Andet» (US-MO-04), each saying whether it was registered in
 * Vejning or added here. «Tilføj linje» adds a forgotten one with a date in the month, and a line
 * opens to be changed or removed. The API adds them to the total, never the page.
 *
 * «Udskriv» prints the statement on A4, where it can also be saved as PDF (US-MO-02 AC3). It waits
 * until everything on the statement is there, and what is printed is StatementPrintout.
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
  unweighedLinesApi = defaultUnweighedLinesApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [lineSheet, setLineSheet] = useState<LineSheet | null>(null)
  const [deletingLine, setDeletingLine] = useState<StatementUnweighedLine | null>(null)
  const [lineFailure, setLineFailure] = useState<SaveProblem | null>(null)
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
  // With the day it was fetched, which the printed statement is dated with.
  const [fetched, setFetched] = useState<{ statement: MonthlyStatement; on: string } | null>(null)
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
        setFetched({ statement: result.value, on: today ?? todayIso() })
        setStatementFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setStatementFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded, chosenCustomerId, monthKey, reloads, today])

  // The statement on screen belongs to the customer and month that are chosen. Older ones are not shown.
  const statement = fetched?.statement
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
  // A line is for an invoiced customer that is not archived (AC4). A new one on the statement is for
  // the statement's customer, and a changed one keeps its own customer as a choice.
  const lineCustomers = (line?: StatementUnweighedLine): Customer[] => {
    if (!shown || !colours) return []
    if (!line) {
      const own = colours.get(shown.customerId)
      return own ? [own] : []
    }
    const choosable = [...colours.values()].filter(
      (customer) => customer.invoiced && !customer.archived,
    )
    const own = colours.get(shown.customerId)
    return own && !choosable.includes(own) ? [...choosable, own] : choosable
  }
  const lineDays = useMemo(() => {
    const last = Number(days.to.slice(-2))
    return Array.from({ length: last }, (_, index) => {
      const value = `${monthKey}-${String(index + 1).padStart(2, '0')}`
      return { value, label: dayLabel(value, { year: month.year, month: month.month, day: 1 }) }
    })
  }, [days, monthKey, month.year, month.month])

  /** Saves a forgotten line or a change (US-MO-04 AC2, AC5), then shows the statement again. */
  async function saveLine(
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
          lineDate: values.lineDate ?? days.from,
          source: 'STATEMENT',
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
    setLineSheet(null)
    setLineFailure(null)
    setReloads((count) => count + 1)
    showToast(`${result.value.description} er ${sheet.line ? 'rettet' : 'gemt'}`)
    return null
  }

  /** Removes a line after «Slet linje?», so it no longer counts in the total (AC5). */
  async function deleteLine(line: StatementUnweighedLine) {
    setDeletingLine(null)
    const result = await unweighedLinesApi.remove(line.id)
    if (result.ok) {
      setLineFailure(null)
      setReloads((count) => count + 1)
      showToast(`${line.description} er slettet`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else {
      setLineFailure({
        text: `${line.description} er ikke slettet. ${unweighedLineFailureText[result.reason]}`,
        offline: result.reason === 'unavailable',
      })
    }
  }

  const addLineButton = (
    <Button
      icon={Plus}
      className="hv-btn-ghost"
      onClick={() => setLineSheet({ key: newEntryKey() })}
    >
      Tilføj linje
    </Button>
  )

  const failure = customersFailure ?? statementFailure
  const failureText = customersFailure
    ? totalsFailureText[customersFailure]
    : statementFailure
      ? statementFailureText[statementFailure]
      : null
  // Not while something failed: the statement on the screen may then be older than the last change.
  const printable = !failure && fetched && shown && rows ? { ...fetched, rows } : null
  useDocumentTitle(printable && statementFileTitle(printable.statement, printable.on))

  return (
    <main className={printable ? 'app-page app-print-page' : 'app-page'}>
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
              {lineFailure && (
                <FailureBanner offline={lineFailure.offline}>{lineFailure.text}</FailureBanner>
              )}
              {shown.lines.length === 0 && (
                <EmptyState title="Ingen vejninger i måneden">
                  {shown.customerName} har ingen vejninger i{' '}
                  {statementMonthLabel(month.year, month.month, false)}.
                </EmptyState>
              )}
              {shown.lines.length === 0 && shown.unweighedLines.length === 0 && (
                <div className="app-statement-add">{addLineButton}</div>
              )}
              {(shown.lines.length > 0 || shown.unweighedLines.length > 0) && rows && (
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
                    <tbody>
                      <tr className="app-statement-group">
                        {/* A heading for the rows below it, so it is not read as a column. */}
                        <th scope="rowgroup" colSpan={4}>
                          Andet
                        </th>
                      </tr>
                      {shown.unweighedLines.map((line) => (
                        <tr key={line.id}>
                          <td>
                            <button
                              type="button"
                              className="app-statement-line-open"
                              aria-label={`Ret ${line.description}, ${sourceText[line.source].toLowerCase()} ${dayInSentence(line.day, statementDay)}`}
                              onClick={() => {
                                setLineFailure(null)
                                setLineSheet({ line })
                              }}
                            >
                              <span className="app-statement-line-text">
                                {line.description}
                                <span className="app-statement-line-source">
                                  {sourceText[line.source]}, {dayInSentence(line.day, statementDay)}
                                </span>
                              </span>
                              <Icon icon={ChevronRight} />
                            </button>
                          </td>
                          <td className="num">–</td>
                          <td className="num">
                            {quantityAndPrice(line.quantity, Number(line.unitPrice))}
                          </td>
                          <td className="num">{amountLabel(Number(line.amount))}</td>
                        </tr>
                      ))}
                      <tr className="app-statement-add-row">
                        <td colSpan={4}>{addLineButton}</td>
                      </tr>
                    </tbody>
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
          <Button
            variant="primary"
            icon={Printer}
            block
            disabled={!printable}
            onClick={() => window.print()}
          >
            Udskriv
          </Button>
          <p className="app-statement-side-hint">
            Vælg «Gem som PDF» i udskriften for at gemme månedsopgørelsen.
          </p>
        </aside>
      </div>
      {printable && (
        <StatementPrintout
          statement={printable.statement}
          rows={printable.rows}
          title={statementTitle(printable.statement.customerName, month)}
          fetchedOn={printable.on}
        />
      )}

      <Presence>
        {lineSheet && shown && (
          <UnweighedLineSheet
            customers={lineCustomers(lineSheet.line)}
            line={
              lineSheet.line && {
                id: lineSheet.line.id,
                customerId: shown.customerId,
                lineDate: lineSheet.line.day,
                source: lineSheet.line.source,
                description: lineSheet.line.description,
                quantity: lineSheet.line.quantity,
                unitPrice: lineSheet.line.unitPrice,
                amount: lineSheet.line.amount,
              }
            }
            days={lineDays}
            onSave={(values) => saveLine(lineSheet, values)}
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
        {deletingLine && shown && (
          <DeleteUnweighedLineSheet
            line={`${deletingLine.description} til ${shown.customerName}`}
            onDelete={() => void deleteLine(deletingLine)}
            onClose={() => setDeletingLine(null)}
          />
        )}
      </Presence>
    </main>
  )
}
