import { Sprout, Tags } from 'lucide-react'
import { useCallback, useEffect, useState } from 'react'
import { Link } from 'react-router'
import { useAuth } from '../auth/AuthContext'
import { paths } from '../auth/startPage'
import {
  containersApi as defaultContainersApi,
  type Container,
  type ContainersApi,
} from '../containers/containersApi'
import { CropForm } from '../crops/CropForm'
import { byCropLabel, cropLabel, weeksLabel } from '../crops/cropText'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
  type CropsFailure,
  type PlantFamily,
} from '../crops/cropsApi'
import { cropFailureText } from '../crops/failureText'
import { FailureBanner } from '../ui/Banner'
import { AddButton } from '../ui/AddButton'
import { Button } from '../ui/Button'
import { EmptyState } from '../ui/EmptyState'
import { Icon } from '../ui/Icon'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { Switch } from '../ui/Switch'
import { useToast } from '../ui/toastContext'

interface Props {
  /** Replaced in tests. */
  api?: CropsApi
  containersApi?: ContainersApi
}

interface MasterData {
  crops: Crop[]
  categories: Category[]
  plantFamilies: PlantFamily[]
  containers: Container[]
}

/** What is shown in the detail panel: nothing, a new crop, or the crop with this id. */
type Chosen = null | 'new' | string

/**
 * Administration: crops with category, plant family, expected weeks and containers (US-MD-01).
 * The list holds archived crops too, so they can be restored, but hides them unless asked.
 */
export function CropsPage({ api = defaultCropsApi, containersApi = defaultContainersApi }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [data, setData] = useState<MasterData | null>(null)
  const [loadFailure, setLoadFailure] = useState<CropsFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<CropsFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)
  const [showArchived, setShowArchived] = useState(false)

  useEffect(() => {
    let cancelled = false
    Promise.all([
      api.listCrops(true),
      api.listCategories(),
      api.listPlantFamilies(),
      containersApi.list(),
    ]).then(([crops, categories, plantFamilies, containers]) => {
      if (cancelled) return
      for (const result of [crops, categories, plantFamilies, containers]) {
        if (!result.ok) {
          if (result.reason === 'session-ended') sessionEnded('session-ended')
          else setLoadFailure(result.reason === 'name-taken' ? 'unavailable' : result.reason)
          return
        }
      }
      if (crops.ok && categories.ok && plantFamilies.ok && containers.ok) {
        setData({
          crops: crops.value,
          categories: categories.value,
          plantFamilies: plantFamilies.value,
          containers: containers.value,
        })
      }
    })
    return () => {
      cancelled = true
    }
  }, [api, containersApi, sessionEnded])

  const choose = useCallback((next: Chosen) => {
    setActionFailure(null)
    setChosen(next)
  }, [])

  function store(crop: Crop, message: string) {
    setData((current) =>
      current
        ? {
            ...current,
            crops: [...current.crops.filter((c) => c.id !== crop.id), crop].sort(byCropLabel),
          }
        : current,
    )
    // An archived crop leaves the list unless archived ones are shown.
    choose(crop.archived && !showArchived ? null : crop.id)
    showToast(message)
  }

  async function setArchived(crop: Crop, archived: boolean) {
    setActionFailure(null)
    const result = archived ? await api.archiveCrop(crop.id) : await api.restoreCrop(crop.id)
    if (result.ok) {
      store(result.value, `${cropLabel(crop)} er ${archived ? 'arkiveret' : 'genskabt'}`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  const shown = data?.crops.filter((crop) => showArchived || !crop.archived) ?? []
  const archivedCount = data?.crops.filter((crop) => crop.archived).length ?? 0
  const selected = data?.crops.find((crop) => crop.id === chosen)
  const hasCategories = (data?.categories.length ?? 0) > 0
  const formProps = data && {
    categories: data.categories,
    plantFamilies: data.plantFamilies,
    containers: data.containers,
    onSaved: (crop: Crop) => store(crop, `${cropLabel(crop)} er gemt`),
    onCancel: () => choose(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="crops-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="crops-heading"
        title="Afgrøder"
        actions={hasCategories && <AddButton label="Ny afgrøde" onClick={() => choose('new')} />}
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {cropFailureText[loadFailure]}
        </FailureBanner>
      )}
      {!data && !loadFailure && <Loading text="Henter afgrøderne …" />}

      {data && !hasCategories && (
        <EmptyState
          icon={Tags}
          title="Ingen kategorier endnu"
          action={
            <Link className="hv-btn" to={paths.cropGroups}>
              <Icon icon={Tags} />
              Gå til Kategorier og plantefamilier
            </Link>
          }
        >
          En afgrøde skal have en kategori. Opret først kategorierne.
        </EmptyState>
      )}

      {data && hasCategories && data.crops.length === 0 && chosen !== 'new' && (
        <EmptyState icon={Sprout} title="Ingen afgrøder endnu">
          Opret de afgrøder, gården dyrker.
        </EmptyState>
      )}

      {data && formProps && hasCategories && (data.crops.length > 0 || chosen === 'new') && (
        <ListDetail
          listLabel="Afgrøder"
          listTop={
            archivedCount > 0 && (
              <div className="app-list-top">
                <Switch checked={showArchived} onChange={setShowArchived}>
                  Vis arkiverede ({archivedCount})
                </Switch>
              </div>
            )
          }
          list={
            <ul className="hv-list">
              {data.categories.map((category) => {
                const inGroup = shown.filter((crop) => crop.categoryId === category.id)
                if (inGroup.length === 0) return null
                return [
                  <ListGroup key={category.id} label={category.name} count={inGroup.length} />,
                  ...inGroup.map((crop) => (
                    <ListRow
                      key={crop.id}
                      title={cropLabel(crop)}
                      sub={cropSub(crop, data.plantFamilies)}
                      selected={crop.id === chosen}
                      onSelect={() => choose(crop.id)}
                    />
                  )),
                ]
              })}
            </ul>
          }
          detail={
            chosen === 'new' ? (
              <CropForm key="new" save={api.createCrop} {...formProps} />
            ) : selected ? (
              <div className="app-detail">
                {selected.archived ? (
                  <>
                    <h3 className="title-2">{cropLabel(selected)}</h3>
                    <p className="app-muted">
                      {cropLabel(selected)} er arkiveret og kan ikke vælges i høstlisten og
                      bestillinger.
                    </p>
                  </>
                ) : (
                  <CropForm
                    key={JSON.stringify(selected)}
                    crop={selected}
                    save={(input) => api.changeCrop(selected.id, input)}
                    {...formProps}
                  />
                )}
                {actionFailure && (
                  <FailureBanner offline={actionFailure === 'unavailable'}>
                    {cropFailureText[actionFailure]}
                  </FailureBanner>
                )}
                <div className="app-detail-end">
                  <Button
                    aria-label={`${selected.archived ? 'Genskab' : 'Arkivér'} ${cropLabel(selected)}`}
                    onClick={() => setArchived(selected, !selected.archived)}
                  >
                    {selected.archived ? 'Genskab' : 'Arkivér'}
                  </Button>
                </div>
              </div>
            ) : null
          }
          hint="Vælg en afgrøde for at rette den."
          backLabel="Alle afgrøder"
          onBack={() => choose(null)}
        />
      )}
    </section>
  )
}

/** Line 2 of the row: plant family and expected weeks, and archived when it is. */
function cropSub(crop: Crop, plantFamilies: PlantFamily[]): string {
  const family = plantFamilies.find((f) => f.id === crop.plantFamilyId)?.name
  const weeks = weeksLabel(crop)?.toLowerCase()
  const parts = [crop.archived ? 'Arkiveret' : null, family, weeks].filter(Boolean)
  const text = parts.length > 0 ? parts.join(', ') : 'Ingen plantefamilie'
  return text.charAt(0).toUpperCase() + text.slice(1)
}
