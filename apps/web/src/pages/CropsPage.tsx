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

/** What is being edited: nothing, a new crop, or the crop with this id. */
type Editing = null | 'new' | string

/**
 * Administration: crops with category, plant family, expected weeks and containers (US-MD-01).
 * The list holds archived crops too, so they can be restored, but hides them unless asked.
 */
export function CropsPage({ api = defaultCropsApi, containersApi = defaultContainersApi }: Props) {
  const { sessionEnded } = useAuth()
  const [data, setData] = useState<MasterData | null>(null)
  const [loadFailure, setLoadFailure] = useState<CropsFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<CropsFailure | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [notice, setNotice] = useState<string | null>(null)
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

  const store = useCallback((crop: Crop, message: string) => {
    setData((current) =>
      current
        ? {
            ...current,
            crops: [...current.crops.filter((c) => c.id !== crop.id), crop].sort(byCropLabel),
          }
        : current,
    )
    setEditing(null)
    setActionFailure(null)
    setNotice(message)
  }, [])

  function edit(next: Editing) {
    setNotice(null)
    setActionFailure(null)
    setEditing(next)
  }

  async function setArchived(crop: Crop, archived: boolean) {
    setNotice(null)
    const result = archived ? await api.archiveCrop(crop.id) : await api.restoreCrop(crop.id)
    if (result.ok) {
      store(
        result.value,
        archived ? `${cropLabel(crop)} er arkiveret.` : `${cropLabel(crop)} er genskabt.`,
      )
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  const formProps = data && {
    categories: data.categories,
    plantFamilies: data.plantFamilies,
    containers: data.containers,
    onSaved: (crop: Crop) => store(crop, `${cropLabel(crop)} er gemt.`),
    onCancel: () => setEditing(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  const shown = data?.crops.filter((crop) => showArchived || !crop.archived) ?? []
  const archivedCount = data?.crops.filter((crop) => crop.archived).length ?? 0

  return (
    <section aria-labelledby="crops-heading">
      <div className="section-heading">
        <h2 id="crops-heading">Afgrøder</h2>
        {data && data.categories.length > 0 && editing !== 'new' && (
          <button type="button" className="button button-primary" onClick={() => edit('new')}>
            Ny afgrøde
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {actionFailure && (
        <p role="alert" className="alert">
          {cropFailureText[actionFailure]}
        </p>
      )}
      {loadFailure && (
        <p role="alert" className="alert">
          {cropFailureText[loadFailure]}
        </p>
      )}
      {!data && !loadFailure && <p className="loading">Indlæser …</p>}

      {data && data.categories.length === 0 && (
        <p>
          En afgrøde skal have en kategori. Opret først kategorierne under{' '}
          <Link to={paths.cropGroups}>Kategorier og plantefamilier</Link>.
        </p>
      )}

      {formProps && editing === 'new' && <CropForm save={api.createCrop} {...formProps} />}

      {data && archivedCount > 0 && (
        <label className="choice archived-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => setShowArchived(event.target.checked)}
          />
          Vis arkiverede ({archivedCount})
        </label>
      )}

      {data && data.categories.length > 0 && shown.length === 0 && editing !== 'new' && (
        <p>Der er ingen afgrøder endnu.</p>
      )}

      {data &&
        formProps &&
        data.categories
          .map((category) => ({
            category,
            crops: shown.filter((crop) => crop.categoryId === category.id),
          }))
          .filter((group) => group.crops.length > 0)
          .map(({ category, crops }) => (
            <section
              key={category.id}
              aria-labelledby={`category-${category.id}`}
              className="crop-group"
            >
              <h3 id={`category-${category.id}`}>{category.name}</h3>
              <ul className="container-list">
                {crops.map((crop) =>
                  editing === crop.id ? (
                    <li key={crop.id}>
                      <CropForm
                        crop={crop}
                        save={(input) => api.changeCrop(crop.id, input)}
                        {...formProps}
                      />
                    </li>
                  ) : (
                    <CropCard
                      key={crop.id}
                      crop={crop}
                      data={data}
                      onEdit={() => edit(crop.id)}
                      onArchive={(archived) => setArchived(crop, archived)}
                    />
                  ),
                )}
              </ul>
            </section>
          ))}
    </section>
  )
}

interface CardProps {
  crop: Crop
  data: MasterData
  onEdit(): void
  onArchive(archived: boolean): void
}

function CropCard({ crop, data, onEdit, onArchive }: CardProps) {
  const label = cropLabel(crop)
  const family = data.plantFamilies.find((f) => f.id === crop.plantFamilyId)
  const weeks = weeksLabel(crop)
  const containerNames = data.containers
    .filter((container) => crop.containerIds.includes(container.id))
    .map((container) => container.name)
  const id = `crop-${crop.id}`

  return (
    <li
      className={
        crop.archived ? 'container-card crop-card crop-card-archived' : 'container-card crop-card'
      }
      aria-labelledby={id}
    >
      <span className="container-summary">
        <strong id={id}>{label}</strong>
        <span>{[family?.name, weeks].filter(Boolean).join(' · ') || 'Ingen plantefamilie'}</span>
        <span>
          {containerNames.length > 0
            ? `Beholdere: ${containerNames.join(', ')}`
            : 'Ingen beholdere valgt'}
        </span>
        {crop.archived && <span className="tag tag-inactive">Arkiveret</span>}
      </span>
      <span className="actions">
        {!crop.archived && (
          <button type="button" className="button" aria-label={`Ret ${label}`} onClick={onEdit}>
            Ret
          </button>
        )}
        <button
          type="button"
          className="button"
          aria-label={crop.archived ? `Genskab ${label}` : `Arkivér ${label}`}
          onClick={() => onArchive(!crop.archived)}
        >
          {crop.archived ? 'Genskab' : 'Arkivér'}
        </button>
      </span>
    </li>
  )
}
