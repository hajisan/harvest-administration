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
import { periodLabel, weeksLabel } from '../seasons/seasonText'

interface Props {
  /** Replaced in tests. */
  api?: SeasonsApi
  /** The year shown first. Replaced in tests, so they do not depend on today's date. */
  initialYear?: number
}

/** What is being edited: nothing, a new season, or the season with this id. */
type Editing = null | 'new' | string

/**
 * Administration: the farm's seasons in ISO weeks (US-MD-04). A season repeats every year, so the
 * page shows the dates for one year at a time. A season across the new year belongs to the year it
 * starts in.
 */
export function SeasonsPage({ api = defaultSeasonsApi, initialYear }: Props) {
  const { sessionEnded } = useAuth()
  const [year, setYear] = useState(() => initialYear ?? new Date().getFullYear())
  const [seasons, setSeasons] = useState<Season[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<SeasonsFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<SeasonsFailure | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [confirmingDelete, setConfirmingDelete] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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

  function clearMessages() {
    setNotice(null)
    setActionFailure(null)
  }

  function edit(next: Editing) {
    clearMessages()
    setConfirmingDelete(null)
    setEditing(next)
  }

  function store(season: Season) {
    setSeasons((current) =>
      [...(current ?? []).filter((s) => s.id !== season.id), season].sort(byStart),
    )
    setEditing(null)
    setActionFailure(null)
    setNotice(`${season.name} er gemt.`)
  }

  async function remove(season: Season) {
    clearMessages()
    const result = await api.remove(season.id)
    setConfirmingDelete(null)
    if (result.ok) {
      setSeasons((current) => (current ?? []).filter((s) => s.id !== season.id))
      setNotice(`${season.name} er slettet.`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  const formProps = {
    onSaved: store,
    onCancel: () => setEditing(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="seasons-heading">
      <div className="section-heading">
        <h2 id="seasons-heading">Sæsoner</h2>
        {editing !== 'new' && (
          <button type="button" className="button button-primary" onClick={() => edit('new')}>
            Ny sæson
          </button>
        )}
      </div>

      <div className="year-stepper" role="group" aria-label="År">
        <button
          type="button"
          className="button"
          aria-label={`Vis ${year - 1}`}
          onClick={() => setYear(year - 1)}
        >
          ‹
        </button>
        <strong aria-live="polite">{year}</strong>
        <button
          type="button"
          className="button"
          aria-label={`Vis ${year + 1}`}
          onClick={() => setYear(year + 1)}
        >
          ›
        </button>
      </div>

      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {actionFailure && (
        <p role="alert" className="alert">
          {failureText[actionFailure]}
        </p>
      )}
      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {!seasons && !loadFailure && <p className="loading">Indlæser …</p>}

      {editing === 'new' && <SeasonForm save={(input) => api.create(year, input)} {...formProps} />}

      {seasons && seasons.length === 0 && editing !== 'new' && (
        <p>
          Der er ingen sæsoner endnu. Opret gårdens sæsoner med ugenumre, fx vinter fra uge 49 til
          uge 12.
        </p>
      )}

      {seasons && seasons.length > 0 && (
        <ul className="container-list">
          {seasons.map((season) =>
            editing === season.id ? (
              <li key={season.id}>
                <SeasonForm
                  season={season}
                  save={(input) => api.change(year, season.id, input)}
                  {...formProps}
                />
              </li>
            ) : (
              <SeasonCard
                key={season.id}
                season={season}
                confirmingDelete={confirmingDelete === season.id}
                onEdit={() => edit(season.id)}
                onDelete={() => {
                  clearMessages()
                  setConfirmingDelete(season.id)
                }}
                onConfirmDelete={() => remove(season)}
                onCancelDelete={() => setConfirmingDelete(null)}
              />
            ),
          )}
        </ul>
      )}
    </section>
  )
}

interface CardProps {
  season: Season
  confirmingDelete: boolean
  onEdit(): void
  onDelete(): void
  onConfirmDelete(): void
  onCancelDelete(): void
}

function SeasonCard({
  season,
  confirmingDelete,
  onEdit,
  onDelete,
  onConfirmDelete,
  onCancelDelete,
}: CardProps) {
  const id = `season-${season.id}`
  return (
    <li className="container-card crop-card" aria-labelledby={id}>
      <span className="container-summary">
        <strong id={id}>{season.name}</strong>
        <span>{weeksLabel(season)}</span>
        <span className="season-period">
          {season.year}: {periodLabel(season)}
        </span>
        {season.spansNewYear && (
          <span className="tags">
            <span className="tag">Går over nytår</span>
          </span>
        )}
      </span>
      {confirmingDelete ? (
        <span className="actions" role="group" aria-label={`Slet ${season.name}?`}>
          <button type="button" className="button button-danger" onClick={onConfirmDelete}>
            Ja, slet
          </button>
          <button type="button" className="button" onClick={onCancelDelete}>
            Annuller
          </button>
        </span>
      ) : (
        <span className="actions">
          <button
            type="button"
            className="button"
            aria-label={`Ret ${season.name}`}
            onClick={onEdit}
          >
            Ret
          </button>
          <button
            type="button"
            className="button"
            aria-label={`Slet ${season.name}`}
            onClick={onDelete}
          >
            Slet
          </button>
        </span>
      )}
    </li>
  )
}

/** The order the API lists them in: by from-week, then name. */
function byStart(a: Season, b: Season) {
  return a.fromWeek - b.fromWeek || a.name.localeCompare(b.name, 'da')
}
