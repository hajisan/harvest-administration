import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { ContainerForm } from '../containers/ContainerForm'
import { ContainerIcon, CrateGlyph } from '../containers/ContainerIcon'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
  type ContainersFailure,
} from '../containers/containersApi'
import { failureText } from '../containers/failureText'
import { FailureBanner } from '../ui/Banner'
import { AddButton } from '../ui/AddButton'
import { EmptyState } from '../ui/EmptyState'
import { ListDetail } from '../ui/ListDetail'
import { ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'

interface Props {
  /** Replaced in tests. */
  api?: ContainersApi
}

/** What is shown in the detail panel: nothing, a new container, or the container with this id. */
type Chosen = null | 'new' | string

/** Administration: containers with tare and icon (US-MD-03). */
export function ContainersPage({ api = defaultContainersApi }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [containers, setContainers] = useState<Container[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<ContainersFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)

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

  function store(container: Container) {
    setContainers((current) =>
      [...(current ?? []).filter((c) => c.id !== container.id), container].sort(byName),
    )
    setChosen(container.id)
    showToast(`${container.name} er gemt`)
  }

  const selected = containers?.find((container) => container.id === chosen)
  const formProps = {
    onSaved: store,
    onCancel: () => setChosen(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="containers-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="containers-heading"
        title="Beholdere"
        actions={
          // Only once the list is read, because the form opens next to it.
          containers && <AddButton label="Ny beholder" onClick={() => setChosen('new')} />
        }
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!containers && !loadFailure && <Loading text="Henter beholderne …" />}

      {containers && containers.length === 0 && chosen !== 'new' && (
        <EmptyState icon={CrateGlyph} title="Ingen beholdere endnu">
          Opret de beholdere, der vejes i, med deres tara.
        </EmptyState>
      )}

      {containers && (containers.length > 0 || chosen === 'new') && (
        <ListDetail
          listLabel="Beholdere"
          list={
            <ul className="hv-list">
              {containers.map((container) => (
                <ListRow
                  key={container.id}
                  leading={
                    <span className="hv-cplate">
                      <ContainerIcon icon={container.icon} />
                    </span>
                  }
                  title={container.name}
                  sub={`Tara ${container.tareGrams.toLocaleString('da-DK')} g`}
                  selected={container.id === chosen}
                  onSelect={() => setChosen(container.id)}
                />
              ))}
            </ul>
          }
          detail={
            chosen === 'new' ? (
              <ContainerForm key="new" save={api.create} {...formProps} />
            ) : selected ? (
              <div className="app-detail">
                <ContainerForm
                  key={`${selected.id}-${selected.name}-${selected.tareGrams}-${selected.icon}`}
                  container={selected}
                  save={(input) => api.change(selected.id, input)}
                  {...formProps}
                />
              </div>
            ) : null
          }
          hint="Vælg en beholder for at rette den."
          backLabel="Alle beholdere"
          onBack={() => setChosen(null)}
        />
      )}
    </section>
  )
}

function byName(a: Container, b: Container) {
  return a.name.localeCompare(b.name, 'da')
}
