import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ContainerForm } from '../containers/ContainerForm'
import { ContainerIcon } from '../containers/ContainerIcon'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
  type ContainersFailure,
} from '../containers/containersApi'
import { failureText } from '../containers/failureText'

interface Props {
  /** Replaced in tests. */
  api?: ContainersApi
}

/** What is being edited: nothing, a new container, or the container with this id. */
type Editing = null | 'new' | string

/** Administration: containers with tare and icon (US-MD-03). */
export function ContainersPage({ api = defaultContainersApi }: Props) {
  const { sessionEnded } = useAuth()
  const [containers, setContainers] = useState<Container[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<ContainersFailure | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [saved, setSaved] = useState<string | null>(null)

  useEffect(() => {
    let cancelled = false
    api.list().then((result) => {
      if (cancelled) return
      if (result.ok) setContainers(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  function edit(next: Editing) {
    setSaved(null)
    setEditing(next)
  }

  function store(container: Container) {
    setContainers((current) =>
      [...(current ?? []).filter((c) => c.id !== container.id), container].sort(byName),
    )
    setEditing(null)
    setSaved(container.name)
  }

  const formProps = {
    onSaved: store,
    onCancel: () => setEditing(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="containers-heading">
      <div className="section-heading">
        <h2 id="containers-heading">Beholdere</h2>
        {editing !== 'new' && (
          <button type="button" className="button button-primary" onClick={() => edit('new')}>
            Ny beholder
          </button>
        )}
      </div>

      {saved && (
        <p role="status" className="notice">
          {saved} er gemt.
        </p>
      )}

      {editing === 'new' && <ContainerForm save={api.create} {...formProps} />}

      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {!containers && !loadFailure && <p className="loading">Indlæser …</p>}
      {containers?.length === 0 && editing !== 'new' && (
        <p>Der er ingen beholdere endnu. Opret de beholdere, der vejes i.</p>
      )}

      {containers && containers.length > 0 && (
        <ul className="container-list">
          {containers.map((container) =>
            editing === container.id ? (
              <li key={container.id}>
                <ContainerForm
                  container={container}
                  save={(input) => api.change(container.id, input)}
                  {...formProps}
                />
              </li>
            ) : (
              <li
                key={container.id}
                className="container-card"
                aria-labelledby={`container-${container.id}`}
              >
                <ContainerIcon icon={container.icon} />
                <span className="container-summary">
                  <strong id={`container-${container.id}`}>{container.name}</strong>
                  <span>Tara {container.tareGrams.toLocaleString('da-DK')} g</span>
                </span>
                <button
                  type="button"
                  className="button"
                  aria-label={`Ret ${container.name}`}
                  onClick={() => edit(container.id)}
                >
                  Ret
                </button>
              </li>
            ),
          )}
        </ul>
      )}
    </section>
  )
}

function byName(a: Container, b: Container) {
  return a.name.localeCompare(b.name, 'da')
}
