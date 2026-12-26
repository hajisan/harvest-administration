import { useCallback, useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { paths } from '../auth/startPage'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
} from '../crops/cropsApi'
import { byCropLabel, cropLabel } from '../crops/cropText'
import { failureText, priceInvalidText } from '../prices/failureText'
import {
  leftOutText,
  lineState,
  lineStateText,
  periodDraft,
  pricesToSave,
  saveLabel,
  savedText,
  type DraftLine,
} from '../prices/newPeriodDraft'
import { parsePrice, priceInput, priceLabel, todayIso, weeksLabel } from '../prices/priceText'
import {
  pricesApi as defaultPricesApi,
  type CropPrice,
  type PricesApi,
  type PricesFailure,
} from '../prices/pricesApi'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Field } from '../ui/Field'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import { weekDatesLabel, weekLabel } from '../weeks/dateText'
import { daysOfWeek, isoWeekOf, parseIsoDay, parseWeek, shiftWeek } from '../weeks/weeks'

/** The API's range for the year a price starts in. */
const FIRST_YEAR = 2000
const LAST_YEAR = 2100

/** A 409: a crop got a price from the week while the administrator was copying. */
const overlapText =
  'En afgrøde har fået en pris fra ugen, mens du rettede. Listen er hentet igen, så tjek den og gem igen.'

interface Props {
  /** Replaced in tests. */
  api?: PricesApi
  cropsApi?: CropsApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

type WeekProblem = 'year-invalid' | 'week-invalid'

/** The new period's week as typed, or why it cannot be read. */
function readWeek(
  yearText: string,
  weekText: string,
): { ok: true; fromYear: number; fromWeek: number } | { ok: false; reason: WeekProblem } {
  const fromYear = Number(yearText.trim())
  if (!/^\d{4}$/.test(yearText.trim()) || fromYear < FIRST_YEAR || fromYear > LAST_YEAR) {
    return { ok: false, reason: 'year-invalid' }
  }
  const fromWeek = parseWeek(weekText)
  // Week 53 only exists in some years: its Monday must still be in week 53 of the year.
  if (fromWeek === null || isoWeekOf(daysOfWeek(fromYear, fromWeek).monday).week !== fromWeek) {
    return { ok: false, reason: 'week-invalid' }
  }
  return { ok: true, fromYear, fromWeek }
}

/**
 * A new price period from the previous one (US-PR-06): the prices valid the week before are
 * copied, the administrator changes the ones that change, and only those, and prices that would
 * otherwise end, are saved from Monday of the week. Each is created as a single new price is, so
 * the previous price ends the day before (US-PR-01 AC2). Administrators only.
 */
export function NewPricePeriodPage({
  api = defaultPricesApi,
  cropsApi = defaultCropsApi,
  today,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const navigate = useNavigate()
  const current = useMemo(() => parseIsoDay(today ?? todayIso()), [today])
  const nextWeek = useMemo(() => {
    const { weekYear, week } = isoWeekOf(current)
    return shiftWeek(weekYear, week, 1)
  }, [current])
  const [crops, setCrops] = useState<Crop[] | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [prices, setPrices] = useState<CropPrice[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [yearText, setYearText] = useState(String(nextWeek.weekYear))
  const [weekText, setWeekText] = useState(String(nextWeek.week))
  const [typed, setTyped] = useState<Record<string, string>>({})
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [saveFailure, setSaveFailure] = useState<PricesFailure | null>(null)
  const [saving, setSaving] = useState(false)

  const failed = useCallback(
    (reason: CommonFailure) => {
      if (reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(reason)
    },
    [sessionEnded],
  )

  useEffect(() => {
    let cancelled = false
    Promise.all([cropsApi.listCrops(false), cropsApi.listCategories(), api.list()]).then(
      ([cropsResult, categoriesResult, pricesResult]) => {
        if (cancelled) return
        if (cropsResult.ok && categoriesResult.ok && pricesResult.ok) {
          setCrops([...cropsResult.value].sort(byCropLabel))
          setCategories(categoriesResult.value)
          setPrices(pricesResult.value)
          return
        }
        const failure = [cropsResult, categoriesResult, pricesResult].find((result) => !result.ok)
        const reason = failure && !failure.ok ? failure.reason : null
        // The lists never answer 409, so a name conflict cannot occur here.
        if (reason && reason !== 'name-taken') failed(reason)
      },
    )
    return () => {
      cancelled = true
    }
  }, [api, cropsApi, failed])

  const week = useMemo(() => readWeek(yearText, weekText), [yearText, weekText])
  const draft = useMemo(
    () =>
      crops && prices && week.ok ? periodDraft(crops, prices, week.fromYear, week.fromWeek) : null,
    [crops, prices, week],
  )

  const groups = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('da')
    const shown = (draft?.lines ?? []).filter((line) =>
      cropLabel(line.crop).toLocaleLowerCase('da').includes(needle),
    )
    return categories
      .map((category) => ({
        category,
        lines: shown.filter((line) => line.crop.categoryId === category.id),
      }))
      .filter((group) => group.lines.length > 0)
  }, [draft, categories, query])

  const toSave = draft ? pricesToSave(draft.lines, typed) : []
  const leftOut = draft ? leftOutText(draft) : null
  const unreadable = draft?.lines.find((line) => lineState(line, typed[line.crop.id]) === 'invalid')
  const selected = draft?.lines.find((line) => line.crop.id === selectedId)

  async function save() {
    if (!draft || !week.ok || toSave.length === 0 || unreadable) return
    setSaving(true)
    setSaveFailure(null)
    const result = await api.startPeriod({
      fromYear: week.fromYear,
      fromWeek: week.fromWeek,
      prices: toSave,
    })
    setSaving(false)
    if (result.ok) {
      showToast(savedText(result.value.length, week.fromWeek))
      navigate(paths.prices)
      return
    }
    if (result.reason === 'session-ended') {
      sessionEnded('session-ended')
      return
    }
    setSaveFailure(result.reason)
    if (result.reason === 'overlap') {
      // The crop that got a price from the week moves out of the copy.
      const reloaded = await api.list()
      if (reloaded.ok) setPrices(reloaded.value)
    }
  }

  const shownWeek = week.ok ? week : { fromYear: nextWeek.weekYear, fromWeek: nextWeek.week }

  return (
    <main className="app-page">
      <PageHeader
        title="Ny prisperiode"
        context={
          <WeekContext
            week={weekLabel(shownWeek.fromWeek)}
            dates={weekDatesLabel(shownWeek.fromYear, shownWeek.fromWeek, current)}
          />
        }
        actions={<Button onClick={() => navigate(paths.prices)}>Tilbage til Priser</Button>}
      />
      <div className="app-page-body">
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {failureText[loadFailure]}
          </FailureBanner>
        )}
        {!crops && !loadFailure && <Loading text="Henter priserne …" />}
        {crops && (
          <section className="app-form app-card" aria-label="Den nye periode">
            <div className="app-field-row">
              <Field
                label="Fra uge"
                name="fromWeek"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                error={
                  !week.ok && week.reason === 'week-invalid'
                    ? `Skriv en uge, der findes i ${yearText.trim() || 'året'}.`
                    : null
                }
                value={weekText}
                onChange={(event) => setWeekText(event.target.value)}
              />
              <Field
                label="År"
                name="fromYear"
                type="text"
                inputMode="numeric"
                pattern="[0-9]*"
                autoComplete="off"
                error={
                  !week.ok && week.reason === 'year-invalid'
                    ? `Året skal være et helt tal fra ${FIRST_YEAR} til ${LAST_YEAR}.`
                    : null
                }
                value={yearText}
                onChange={(event) => setYearText(event.target.value)}
              />
            </div>
            {draft && (
              <>
                <p className="app-muted">
                  Priserne fra uge {draft.sourceWeek} er kopieret. Ret dem, der ændrer sig. Kun
                  ændrede priser gemmes, fra mandag i uge {shownWeek.fromWeek}.
                </p>
                {leftOut && <p className="app-muted">{leftOut}</p>}
              </>
            )}
          </section>
        )}
        {draft && draft.lines.length === 0 && (
          <EmptyState title={`Ingen priser i uge ${draft.sourceWeek}`}>
            Der er ingen priser at kopiere. Sæt priserne enkeltvis på Priser.
          </EmptyState>
        )}
      </div>

      {draft && draft.lines.length > 0 && (
        <>
          <ListDetail
            listLabel="Afgrøder"
            listTop={
              <div className="app-list-top">
                <Field
                  label="Søg afgrøde"
                  type="search"
                  autoComplete="off"
                  value={query}
                  onChange={(event) => setQuery(event.target.value)}
                />
              </div>
            }
            list={
              <ul className="hv-list">
                {groups.map(({ category, lines }) => [
                  <ListGroup key={category.id} label={category.name} count={lines.length} />,
                  ...lines.map((line) => {
                    const text = typed[line.crop.id]
                    const newPrice = text === undefined ? line.source.pricePerKg : parsePrice(text)
                    return (
                      <ListRow
                        key={line.crop.id}
                        title={cropLabel(line.crop)}
                        sub={lineStateText(line, lineState(line, text))}
                        end={newPrice === null ? '–' : priceLabel(newPrice)}
                        selected={line.crop.id === selectedId}
                        onSelect={() => setSelectedId(line.crop.id)}
                      />
                    )
                  }),
                ])}
              </ul>
            }
            detail={
              selected && (
                <LineDetail
                  key={selected.crop.id}
                  line={selected}
                  fromWeek={shownWeek.fromWeek}
                  typed={typed[selected.crop.id]}
                  onType={(text) => setTyped((all) => ({ ...all, [selected.crop.id]: text }))}
                />
              )
            }
            hint="Vælg en afgrøde for at ændre dens pris."
            backLabel="Alle afgrøder"
            onBack={() => setSelectedId(null)}
          />
          <footer className="app-period-foot">
            {saveFailure && (
              <FailureBanner offline={saveFailure === 'unavailable'}>
                {saveFailure === 'overlap' ? overlapText : failureText[saveFailure]}
              </FailureBanner>
            )}
            {unreadable && (
              <p className="app-muted">
                Ret prisen for {cropLabel(unreadable.crop)}, før du gemmer.
              </p>
            )}
            <Button
              variant="primary"
              large
              // aria-disabled, as the design system styles it: the button stays in the tab order
              // and says why there is nothing to save. `save` checks the same conditions.
              aria-disabled={toSave.length === 0 || Boolean(unreadable) ? true : undefined}
              disabled={saving}
              onClick={() => void save()}
            >
              {saving ? 'Gemmer …' : saveLabel(toSave.length, shownWeek.fromWeek)}
            </Button>
          </footer>
        </>
      )}
    </main>
  )
}

interface LineDetailProps {
  line: DraftLine
  fromWeek: number
  typed: string | undefined
  onType(text: string): void
}

/** The chosen crop: its copied price and the price it gets from the new period. */
function LineDetail({ line, fromWeek, typed, onType }: LineDetailProps) {
  const state = lineState(line, typed)
  return (
    <section className="app-detail" aria-labelledby="period-crop-heading">
      <h2 id="period-crop-heading" className="title-2">
        {cropLabel(line.crop)}
      </h2>
      <p className="app-muted">
        Kopieret: {priceLabel(line.source.pricePerKg)}, {weeksLabel(line.source).toLowerCase()}
      </p>
      <Field
        label={`Pris pr. kg fra uge ${fromWeek}`}
        unit="kr."
        name="pricePerKg"
        type="text"
        inputMode="decimal"
        autoComplete="off"
        error={state === 'invalid' ? priceInvalidText : null}
        value={typed ?? priceInput(line.source.pricePerKg)}
        onChange={(event) => onType(event.target.value)}
      />
      <p className="app-muted">{lineStateText(line, state)}</p>
    </section>
  )
}
