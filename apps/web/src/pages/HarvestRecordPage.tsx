import { Printer, TriangleAlert } from 'lucide-react'
import { useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { cropLabel } from '../crops/cropText'
import { OrganicCertNumber } from '../organisation/OrganicCertNumber'
import {
  harvestRecordApi as defaultHarvestRecordApi,
  type HarvestRecord,
  type HarvestRecordApi,
  type HarvestRecordSection,
} from '../overview/harvestRecordApi'
import {
  dayColumns,
  dayGramsText,
  harvestRecordFailureText,
  hasSundayWeighing,
  recordFileTitle,
  sectionTitle,
  type DayColumn,
} from '../overview/harvestRecordText'
import { kgLabel } from '../overview/overviewText'
import { OverviewTabs } from '../overview/OverviewTabs'
import { PeriodChoice } from '../overview/PeriodChoice'
import { usePeriodChoice } from '../overview/usePeriodChoice'
import { todayIso } from '../prices/priceText'
import { useDocumentTitle } from '../print/useDocumentTitle'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { documentDateLabel, documentRangeLabel, weekdayAndDateLabel } from '../weeks/dateText'
import { gramsLabel } from '../weighing/weighingText'
import { addDays, isoDay, parseIsoDay } from '../weeks/weeks'

interface Props {
  /** Replaced in tests. */
  api?: HarvestRecordApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

/**
 * Høstopgørelse for the organic inspection (US-OV-05): the net weight per crop and day, in one
 * section per week and customer like the farm's weekly tabs, with the farm's name, its organic
 * certification number, the period and the day it was made. Weights are in grams as in the tabs,
 * and the summary per customer also in kg as on Overblik. «Udskriv» prints it on A4, where each
 * section starts on a new page and the navigation and buttons are left out, so it can be saved as
 * PDF. Laid out like Månedsopgørelse: the document on the left, the period on the right.
 */
export function HarvestRecordPage({ api = defaultHarvestRecordApi, today }: Props) {
  const { sessionEnded } = useAuth()
  const current = useMemo(() => parseIsoDay(today ?? todayIso()), [today])
  const choice = usePeriodChoice(current, 'year')
  const { from, to } = choice
  const [record, setRecord] = useState<HarvestRecord | null>(null)
  const [failure, setFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(null)

  useEffect(() => {
    if (from === null || to === null) return
    let cancelled = false
    void api.record(from, to).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setRecord(result.value)
        setFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded, from, to])

  // The record on screen belongs to the period that is asked for. An older one is not shown.
  const shown = record && record.from === from && record.to === to ? record : null
  useDocumentTitle(shown && choice.period ? recordFileTitle(choice.period) : null)
  const withSunday = shown ? hasSundayWeighing(shown) : false

  return (
    <main className="app-page app-print-page app-record">
      <PageHeader title="Overblik" />
      <OverviewTabs />
      <div className="app-page-body app-overview app-statement">
        <section className="app-statement-doc app-record-doc" aria-label="Høstopgørelse">
          {failure && (
            <FailureBanner offline={failure === 'unavailable'}>
              {harvestRecordFailureText[failure]}
            </FailureBanner>
          )}
          {choice.period && !shown && !failure && (
            <Loading text="Henter høstopgørelsen …" rows={0} />
          )}
          {shown && (
            <>
              <header className="app-statement-head">
                <div>
                  <h2 className="app-statement-title">Høstopgørelse</h2>
                  <p className="app-statement-sub">
                    {documentRangeLabel(shown.from, shown.to)}, nettovægt
                  </p>
                  <p className="app-record-made">Lavet {documentDateLabel(shown.madeOn)}</p>
                </div>
                <div className="app-statement-farm">
                  <p className="app-statement-farm-name">{shown.organisationName}</p>
                  <OrganicCertNumber
                    number={shown.organicCertNumber}
                    className="app-statement-cert"
                  />
                </div>
              </header>
              {!shown.organicCertNumber && (
                <div className="app-record-screen-only">
                  <Banner tone="warn" icon={TriangleAlert}>
                    Økologinummeret mangler. Skriv det under Indstillinger, Organisation.
                  </Banner>
                </div>
              )}
              <PeriodSummary record={shown} />
              {shown.sections.length === 0 && (
                <EmptyState title="Ingen vejninger i perioden">
                  Der er ikke vejet noget fra {documentRangeLabel(shown.from, shown.to)}.
                </EmptyState>
              )}
              {shown.sections.map((section) => (
                <WeekSection
                  key={`${section.monday} ${section.customerId}`}
                  record={shown}
                  section={section}
                  columns={dayColumns(section.monday, shown.from, shown.to, withSunday)}
                />
              ))}
            </>
          )}
        </section>
        <aside className="app-statement-side" aria-label="Vælg periode">
          <h2 className="app-statement-side-title">Periode</h2>
          <PeriodChoice choice={choice} current={current} className="app-record-period" />
          <Button
            variant="primary"
            icon={Printer}
            block
            disabled={!shown}
            onClick={() => window.print()}
          >
            Udskriv
          </Button>
          <p className="app-statement-side-hint">
            Vælg «Gem som PDF» i udskriften for at gemme høstopgørelsen. Hver uge og kunde står på
            sin egen side.
          </p>
        </aside>
      </div>
    </main>
  )
}

/** Net grams per customer in the period, the same as on Overblik, and in total. */
function PeriodSummary({ record }: { record: HarvestRecord }) {
  return (
    <section className="app-record-summary" aria-labelledby="record-summary">
      <h3 className="app-record-section-title" id="record-summary">
        I alt for perioden
      </h3>
      <div className="app-statement-scroll">
        <table className="hv-table app-record-table">
          <thead>
            <tr>
              <th scope="col">Kunde</th>
              <th scope="col" className="num">
                Nettovægt
              </th>
              <th scope="col" className="num">
                Kg
              </th>
            </tr>
          </thead>
          <tbody>
            {record.customers.map((customer) => (
              <tr key={customer.customerId}>
                <td>{customer.name}</td>
                <td className="num">{gramsLabel(customer.netGrams)}</td>
                <td className="num">{kgLabel(customer.netGrams)}</td>
              </tr>
            ))}
          </tbody>
          <tfoot>
            <tr>
              <td>I alt</td>
              <td className="num">{gramsLabel(record.netGrams)}</td>
              <td className="num">{kgLabel(record.netGrams)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}

/**
 * One customer's week: the crops by category as rows, the days as columns, a total per row and
 * per day, and the week's total. On paper each section starts a page and repeats the farm's name
 * and number, like «ØKO» and the number at the top of each weekly tab in the spreadsheet.
 */
function WeekSection({
  record,
  section,
  columns,
}: {
  record: HarvestRecord
  section: HarvestRecordSection
  columns: DayColumn[]
}) {
  const title = sectionTitle(section.customerName, section.week)
  const sunday = isoDay(addDays(parseIsoDay(section.monday), 6))
  const dayTotal = (day: string) =>
    section.categories
      .flatMap((category) => category.crops)
      .flatMap((crop) => crop.days)
      .filter((entry) => entry.day === day)
      .reduce((sum, entry) => sum + entry.netGrams, 0)
  return (
    <section className="app-record-section" aria-label={title}>
      <p className="app-record-print-only app-record-section-farm">
        {record.organisationName}
        {record.organicCertNumber && `, Økologinummer ${record.organicCertNumber}`}
      </p>
      <h3 className="app-record-section-title">
        {title}{' '}
        <span className="app-record-section-dates">
          {documentRangeLabel(section.monday, sunday)}
        </span>
      </h3>
      <div className="app-statement-scroll">
        <table className="hv-table app-record-table">
          <thead>
            <tr>
              <th scope="col">Afgrøde</th>
              {columns.map((column) => (
                <th
                  key={column.day}
                  scope="col"
                  className={column.inPeriod ? 'num' : 'num app-record-outside'}
                >
                  {weekdayAndDateLabel(column.day)}
                </th>
              ))}
              <th scope="col" className="num">
                I alt
              </th>
            </tr>
          </thead>
          {section.categories.map((category) => (
            <tbody key={category.name}>
              <tr className="app-statement-group">
                <th scope="colgroup" colSpan={columns.length + 2}>
                  {category.name}
                </th>
              </tr>
              {category.crops.map((crop) => (
                <tr key={crop.cropId}>
                  <td>{cropLabel(crop)}</td>
                  {columns.map((column) => (
                    <td key={column.day} className="num">
                      {dayGramsText(crop, column.day)}
                    </td>
                  ))}
                  <td className="num">{gramsLabel(crop.netGrams)}</td>
                </tr>
              ))}
            </tbody>
          ))}
          <tfoot>
            <tr>
              <td>I alt</td>
              {columns.map((column) => {
                const grams = dayTotal(column.day)
                return (
                  <td key={column.day} className="num">
                    {grams > 0 ? gramsLabel(grams) : '–'}
                  </td>
                )
              })}
              <td className="num">{gramsLabel(section.netGrams)}</td>
            </tr>
          </tfoot>
        </table>
      </div>
    </section>
  )
}
