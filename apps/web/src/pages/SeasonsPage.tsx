import { CalendarRange, ChevronLeft, ChevronRight, Trash2 } from 'lucide-react'
import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { failureText } from '../seasons/failureText'
import { SeasonForm } from '../seasons/SeasonForm'
import {
  seasonsApi as defaultSeasonsApi,
  type Season,
  type SeasonsApi,
  type SeasonsFailure,
} from '../seasons/seasonsApi'
import { periodLabel, seasonTitle, weeksLabel } from '../seasons/seasonText'
import { FailureBanner } from '../ui/Banner'
import { AddButton } from '../ui/AddButton'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { IconButton } from '../ui/IconButton'
import { ListDetail } from '../ui/ListDetail'
import { ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import { parseIsoDay } from '../weeks/weeks'

interface Props {
  /** Replaced in tests. */
  api?: SeasonsApi
  /** The year shown first. Replaced in tests, so they do not depend on today's date. */
  initialYear?: number
}

/** What is shown in the detail panel: nothing, a new season, or the season with this id. */
type Chosen = null | 'new' | string

/**
 * Administration: the farm's seasons in ISO weeks (US-MD-04). A season repeats every year, so the
 * page shows the dates for one year at a time. A season across the new year belongs to the year it
 * starts in.
 */
export function SeasonsPage({ api = defaultSeasonsApi, initialYear }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [year, setYear] = useState(() => initialYear ?? new Date().getFullYear())
  const [seasons, setSeasons] = useState<Season[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<SeasonsFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<SeasonsFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)
  const [confirmingDelete, setConfirmingDelete] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.list(year).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setSeasons(result.value)
        setLoadFailure(null)
      } else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, year, sessionEnded])

  function choose(next: Chosen) {
    setActionFailure(null)
    setConfirmingDelete(false)
    setChosen(next)
  }

  function showYear(next: number) {
    choose(null)
    setYear(next)
  }

  function store(season: Season) {
    setSeasons((current) =>
      [...(current ?? []).filter((s) => s.id !== season.id), season].sort(byStart),
    )
    choose(season.id)
    showToast(`${season.name} er gemt`)
  }

  async function remove(season: Season) {
    setActionFailure(null)
    const result = await api.remove(season.id)
    if (result.ok) {
      setSeasons((current) => (current ?? []).filter((s) => s.id !== season.id))
      choose(null)
      showToast(`${season.name} er slettet`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  // The shown year stands over the list, so the dates only carry a year when it is another one.
  const shownYear = parseIsoDay(`${year}-01-01`)
  const selected = seasons?.find((season) => season.id === chosen)
  const formProps = {
    onSaved: store,
    onCancel: () => choose(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="seasons-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="seasons-heading"
        title="Sæsoner"
        controls={
          <span className="hv-period" role="group" aria-label="År">
            <IconButton
              quiet
              icon={ChevronLeft}
              aria-label={`Vis ${year - 1}`}
              onClick={() => showYear(year - 1)}
            />
            <span className="hv-period-label app-period-year" aria-live="polite">
              {year}
            </span>
            <IconButton
              quiet
              icon={ChevronRight}
              aria-label={`Vis ${year + 1}`}
              onClick={() => showYear(year + 1)}
            />
          </span>
        }
        actions={
          // Only once the list is read, because the form opens next to it.
          seasons && <AddButton label="Ny sæson" onClick={() => choose('new')} />
        }
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!seasons && !loadFailure && <Loading text={`Henter sæsonerne for ${year} …`} />}

      {seasons && seasons.length === 0 && chosen !== 'new' && (
        <EmptyState icon={CalendarRange} title="Ingen sæsoner endnu">
          Opret gårdens sæsoner med ugenumre, fx vinter fra uge 49 til uge 12.
        </EmptyState>
      )}

      {seasons && (seasons.length > 0 || chosen === 'new') && (
        <ListDetail
          listLabel="Sæsoner"
          list={
            <ul className="hv-list">
              {seasons.map((season) => (
                <ListRow
                  key={season.id}
                  title={seasonTitle(season)}
                  sub={`${weeksLabel(season)}, ${periodLabel(season, shownYear)}`}
                  selected={season.id === chosen}
                  onSelect={() => choose(season.id)}
                />
              ))}
            </ul>
          }
          detail={
            chosen === 'new' ? (
              <SeasonForm key="new" save={(input) => api.create(year, input)} {...formProps} />
            ) : selected ? (
              <div className="app-detail">
                <SeasonForm
                  key={`${selected.id}-${selected.name}-${selected.fromWeek}-${selected.toWeek}`}
                  season={selected}
                  save={(input) => api.change(year, selected.id, input)}
                  {...formProps}
                />
                {actionFailure && (
                  <FailureBanner offline={actionFailure === 'unavailable'}>
                    {failureText[actionFailure]}
                  </FailureBanner>
                )}
                <div className="app-detail-end">
                  {confirmingDelete ? (
                    <div className="app-confirm" role="group" aria-label={`Slet ${selected.name}`}>
                      <p>{selected.name} bliver slettet for alle år.</p>
                      <span className="app-actions">
                        <Button variant="danger" icon={Trash2} onClick={() => remove(selected)}>
                          Slet sæsonen
                        </Button>
                        <Button onClick={() => setConfirmingDelete(false)}>Behold sæsonen</Button>
                      </span>
                    </div>
                  ) : (
                    <Button
                      variant="danger"
                      icon={Trash2}
                      aria-label={`Slet ${selected.name}`}
                      onClick={() => setConfirmingDelete(true)}
                    >
                      Slet
                    </Button>
                  )}
                </div>
              </div>
            ) : null
          }
          hint="Vælg en sæson for at rette den."
          backLabel="Alle sæsoner"
          onBack={() => choose(null)}
        />
      )}
    </section>
  )
}

/** The order the API lists them in: by from-week, then name. */
function byStart(a: Season, b: Season) {
  return a.fromWeek - b.fromWeek || a.name.localeCompare(b.name, 'da')
}
