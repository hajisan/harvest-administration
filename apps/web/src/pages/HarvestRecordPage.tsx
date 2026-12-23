import { Printer, TriangleAlert } from 'lucide-react'
import { Fragment, memo, useEffect, useMemo, useState } from 'react'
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
import { cropGroups, printedWeekPages, type CropGroup } from '../overview/harvestRecordPrint'
import { OverviewTabs } from '../overview/OverviewTabs'
import { PeriodChoice } from '../overview/PeriodChoice'
import { usePeriodChoice } from '../overview/usePeriodChoice'
import { todayIso } from '../prices/priceText'
import { useDocumentTitle } from '../print/useDocumentTitle'
import { usePrintoutReady } from '../print/usePrintoutReady'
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
 * section starts on a new page, a long one takes several, and the navigation and buttons are left
 * out, so it can be saved as PDF. Laid out like Månedsopgørelse: the document on the left, the period on the right.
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
  const withSunday = useMemo(() => shown !== null && hasSundayWeighing(shown), [shown])
  const printoutReady = usePrintoutReady(shown)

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
                <Fragment key={`${section.monday} ${section.customerId}`}>
                  <WeekSection record={shown} section={section} withSunday={withSunday} />
                  {printoutReady && (
                    <WeekPrintout record={shown} section={section} withSunday={withSunday} />
                  )}
                </Fragment>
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
            disabled={!printoutReady}
            onClick={() => window.print()}
          >
            Udskriv
          </Button>
          <p className="app-statement-side-hint">
            Vælg «Gem som PDF» i udskriften for at gemme høstopgørelsen. Hver uge og kunde begynder
            på en ny side.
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

interface WeekProps {
  record: HarvestRecord
  section: HarvestRecordSection
  withSunday: boolean
}

/**
 * One customer's week: the crops by category as rows, the days as columns, a total per row and
 * per day, and the week's total. On paper each section starts a page and repeats the farm's name
 * and number, like «ØKO» and the number at the top of each weekly tab in the spreadsheet. A week
 * that is too long for one page is printed as WeekPrintout instead.
 */
const WeekSection = memo(function WeekSection({ record, section, withSunday }: WeekProps) {
  return (
    <section
      className="app-record-section"
      aria-label={sectionTitle(section.customerName, section.week)}
    >
      <p className="app-record-print-only app-record-section-farm">{farmLine(record)}</p>
      <WeekTitle section={section} />
      <div className="app-statement-scroll">
        <WeekTable
          record={record}
          section={section}
          withSunday={withSunday}
          groups={cropGroups(section)}
          withTotal
        />
      </div>
    </section>
  )
})

/**
 * A week that is too long for one page, as it is on paper (#177). Hidden on the screen. Each page is
 * a table of its own with its own heads, because Safari does not repeat a table's head and Chromium
 * repeats its total. Shows nothing for a short week, which prints the table on the screen, so a year
 * is not twice as many tables. It must follow its WeekSection: the print rules in index.css leave
 * out a section with a printout after it, so a week is never printed twice and never left out.
 */
const WeekPrintout = memo(function WeekPrintout({ record, section, withSunday }: WeekProps) {
  const name = sectionTitle(section.customerName, section.week)
  const farm = farmLine(record)
  const pages = printedWeekPages(section, {
    farm,
    title: `${name} ${weekDates(section)}`,
    withSunday,
  })
  if (pages.length === 1) return null
  return (
    <div className="app-record-printout" data-testid={`printout ${name}`} hidden>
      {pages.map((groups, index) => {
        const isLast = index === pages.length - 1
        return (
          <section key={groups[0].crops[0].cropId} className="app-record-section">
            <p className="app-printout-page-line app-record-section-farm">
              <span>{farm}</span>
              <span className="app-printout-page-number">Side {index + 1}</span>
            </p>
            <WeekTitle section={section} />
            <WeekTable
              record={record}
              section={section}
              withSunday={withSunday}
              groups={groups}
              withTotal={isLast}
            />
            {!isLast && (
              <p className="app-printout-page-line app-record-continues">
                Fortsætter på næste side
              </p>
            )}
          </section>
        )
      })}
    </div>
  )
})

function farmLine({ organisationName, organicCertNumber }: HarvestRecord): string {
  return organicCertNumber
    ? `${organisationName}, Økologinummer ${organicCertNumber}`
    : organisationName
}

function weekDates(section: HarvestRecordSection): string {
  return documentRangeLabel(section.monday, isoDay(addDays(parseIsoDay(section.monday), 6)))
}

function WeekTitle({ section }: { section: HarvestRecordSection }) {
  return (
    <h3 className="app-record-section-title">
      {sectionTitle(section.customerName, section.week)}{' '}
      <span className="app-record-section-dates">{weekDates(section)}</span>
    </h3>
  )
}

/** A week's crops, or the ones on one printed page, with the week's total when they are the last. */
function WeekTable({
  record,
  section,
  withSunday,
  groups,
  withTotal,
}: WeekProps & { groups: readonly CropGroup[]; withTotal: boolean }) {
  const columns = dayColumns(section.monday, record.from, record.to, withSunday)
  return (
    <table className="hv-table app-record-table app-record-week-table">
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
      {groups.map((group) => (
        <tbody key={group.category}>
          {group.startsHere && (
            <tr className="app-statement-group">
              <th scope="colgroup" colSpan={columns.length + 2}>
                {group.category}
              </th>
            </tr>
          )}
          {group.crops.map((crop) => (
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
      {withTotal && <WeekTotal section={section} columns={columns} />}
    </table>
  )
}

/** The week's total per day and for all of it. */
function WeekTotal({ section, columns }: { section: HarvestRecordSection; columns: DayColumn[] }) {
  const dayTotal = (day: string) =>
    section.categories
      .flatMap((category) => category.crops)
      .flatMap((crop) => crop.days)
      .filter((entry) => entry.day === day)
      .reduce((sum, entry) => sum + entry.netGrams, 0)
  return (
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
  )
}
