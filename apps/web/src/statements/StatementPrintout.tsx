import { useMemo } from 'react'
import { amountLabel } from '../orders/orderText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import { kgLabel } from '../overview/overviewText'
import { documentDateLabel } from '../weeks/dateText'
import { printedPages, provisionalReasons, type PrintedRow } from './statementPrint'
import type { StatementRow } from './statementRows'
import type { MonthlyStatement } from './statementsApi'

interface Props {
  statement: MonthlyStatement
  rows: readonly StatementRow[]
  /** "Restaurant B, november 2026". */
  title: string
  /** The day the figures were fetched, as an ISO date. */
  fetchedOn: string
}

/**
 * The monthly statement on A4 (US-MO-02 AC3), also what «Gem som PDF» saves: the same lines and
 * total as on the screen (AC2), without anything to tap. Hidden on the screen, and shown by the
 * print rules in index.css instead of the page. It is always there, so printing from the browser's
 * own menu gives the same sheet as «Udskriv».
 *
 * Each page is a table of its own with its own head, because Safari does not repeat a table's head.
 * The pages have a number but not how many there are: a page that runs over, e.g. with large
 * margins on an iPad, would make that wrong.
 *
 * A statement that is not final says «Foreløbig opgørelse» with the reasons, and «foreløbig» on
 * each page after the first, so the total is never taken for the final one.
 */
export function StatementPrintout({ statement, rows, title, fetchedOn }: Props) {
  const reasons = useMemo(() => provisionalReasons(statement, fetchedOn), [statement, fetchedOn])
  const pages = useMemo(
    () => printedPages(statement, rows, title, reasons),
    [statement, rows, title, reasons],
  )
  const empty = pages[0].length === 0
  return (
    <div className="app-printout" data-testid="statement-printout" hidden>
      {pages.map((page, index) => (
        <section key={page[0]?.key ?? 'empty'} className="app-printout-page">
          {index === 0 ? (
            <>
              <header className="app-printout-head">
                <div>
                  <h2 className="app-printout-title">{title}</h2>
                  <p>
                    Månedsopgørelse, priser ekskl. moms
                    <br />
                    Lavet {documentDateLabel(fetchedOn)}
                  </p>
                </div>
                <div className="app-printout-farm">
                  <p className="app-printout-farm-name">{statement.organisationName}</p>
                  <OrganicCertNumber number={statement.organicCertNumber} className="" />
                </div>
              </header>
              {reasons.length > 0 && (
                <div className="app-printout-notice">
                  <p className="app-printout-notice-title">Foreløbig opgørelse</p>
                  {reasons.map((reason) => (
                    <p key={reason}>{reason}</p>
                  ))}
                </div>
              )}
            </>
          ) : (
            <p className="app-printout-page-line">
              <span>
                {title}
                {reasons.length > 0 && ', foreløbig'}
              </span>
              <span className="app-printout-page-number">Side {index + 1}</span>
            </p>
          )}
          {empty ? (
            <p>Ingen vejninger i måneden.</p>
          ) : (
            <PageTable
              rows={page}
              total={index === pages.length - 1 ? statement.total : undefined}
            />
          )}
          {index === 0 && pages.length > 1 && (
            <p className="app-printout-page-line">
              <span />
              <span className="app-printout-page-number">Side 1</span>
            </p>
          )}
        </section>
      ))}
    </div>
  )
}

/** One page's lines, and on the last page the total. */
function PageTable({
  rows,
  total,
}: {
  rows: readonly PrintedRow[]
  total?: MonthlyStatement['total']
}) {
  return (
    <table className="hv-table app-printout-table">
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
        {rows.map((row) =>
          row.kind === 'heading' ? (
            <tr key={row.key} className="app-printout-group">
              <th scope="colgroup" colSpan={4}>
                {row.text}
              </th>
            </tr>
          ) : (
            <tr key={row.key}>
              <td>
                {row.text}
                {row.source && <span className="app-printout-source">{row.source}</span>}
              </td>
              <td className="num">{row.weight}</td>
              <td className="num">{row.price}</td>
              <td className="num">{row.amount}</td>
            </tr>
          ),
        )}
      </tbody>
      {total && (
        <tfoot>
          <tr>
            <td>I alt ekskl. moms</td>
            <td className="num">{kgLabel(total.netGrams)}</td>
            <td />
            <td className="num">{amountLabel(Number(total.amount))}</td>
          </tr>
        </tfoot>
      )}
    </table>
  )
}
