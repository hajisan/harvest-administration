import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
  type CropsFailure,
  type PlantFamily,
} from '../crops/cropsApi'
import { categoryFailureText, plantFamilyFailureText } from '../crops/failureText'
import { NameForm } from '../crops/NameForm'
import { FailureBanner } from '../ui/Banner'
import { AddMenu } from '../ui/AddMenu'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'

interface Props {
  /** Replaced in tests. */
  api?: CropsApi
}

type Kind = 'category' | 'family'

/** What is shown in the detail panel: nothing, or a new or existing category or plant family. */
type Chosen = null | { kind: Kind; id: 'new' | string }

interface Named {
  id: string
  name: string
}

const words = {
  category: { singular: 'kategori', failureText: categoryFailureText },
  family: { singular: 'plantefamilie', failureText: plantFamilyFailureText },
}

/**
 * Administration: the categories and plant families crops are grouped in (US-MD-01, AC4). One list
 * with a group for each, and the chosen name to the right.
 */
export function CropGroupsPage({ api = defaultCropsApi }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [plantFamilies, setPlantFamilies] = useState<PlantFamily[] | null>(null)
  const [crops, setCrops] = useState<Crop[]>([])
  const [loadFailure, setLoadFailure] = useState<CropsFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([api.listCategories(), api.listPlantFamilies(), api.listCrops(true)]).then(
      ([cats, families, allCrops]) => {
        if (cancelled) return
        if (cats.ok && families.ok && allCrops.ok) {
          setCategories(cats.value)
          setPlantFamilies(families.value)
          setCrops(allCrops.value)
          return
        }
        const failed = [cats, families, allCrops].find((result) => !result.ok)
        const reason = failed && !failed.ok ? failed.reason : 'unavailable'
        if (reason === 'session-ended') sessionEnded('session-ended')
        else setLoadFailure(reason)
      },
    )
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  function store(kind: Kind, item: Named) {
    const update = (current: Named[] | null) =>
      [...(current ?? []).filter((i) => i.id !== item.id), item].sort(byName)
    if (kind === 'category') setCategories(update)
    else setPlantFamilies(update)
    setChosen({ kind, id: item.id })
    showToast(`${item.name} er gemt`)
  }

  /** "3 afgrøder": how many crops use the name, so it is clear what a rename touches. */
  function cropCount(kind: Kind, id: string): string {
    const count = crops.filter((crop) =>
      kind === 'category' ? crop.categoryId === id : crop.plantFamilyId === id,
    ).length
    if (count === 0) return 'Ingen afgrøder'
    return count === 1 ? '1 afgrøde' : `${count} afgrøder`
  }

  function rows(kind: Kind, items: Named[]) {
    return items.map((item) => (
      <ListRow
        key={item.id}
        title={item.name}
        sub={cropCount(kind, item.id)}
        selected={chosen?.kind === kind && chosen.id === item.id}
        onSelect={() => setChosen({ kind, id: item.id })}
      />
    ))
  }

  function detail() {
    if (!chosen || !categories || !plantFamilies) return null
    const { singular, failureText } = words[chosen.kind]
    const common = {
      failureText,
      onSaved: (item: Named) => store(chosen.kind, item),
      onCancel: () => setChosen(null),
      onSessionEnded: () => sessionEnded('session-ended'),
    }
    if (chosen.id === 'new') {
      return (
        <NameForm
          key={`new-${chosen.kind}`}
          title={`Ny ${singular}`}
          submitLabel={`Opret ${singular}`}
          save={chosen.kind === 'category' ? api.createCategory : api.createPlantFamily}
          {...common}
        />
      )
    }
    const items: Named[] = chosen.kind === 'category' ? categories : plantFamilies
    const item = items.find((i) => i.id === chosen.id)
    if (!item) return null
    const rename = chosen.kind === 'category' ? api.renameCategory : api.renamePlantFamily
    return (
      <NameForm
        key={`${item.id}-${item.name}`}
        title={`Omdøb ${item.name}`}
        submitLabel="Gem navn"
        initial={item.name}
        save={(name) => rename(item.id, name)}
        {...common}
      />
    )
  }

  return (
    <section aria-labelledby="crop-groups-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="crop-groups-heading"
        title="Kategorier og plantefamilier"
        actions={
          // Only once the lists are read, because the form opens next to them.
          categories &&
          plantFamilies && (
            <AddMenu
              label="Ny"
              items={[
                {
                  label: 'Ny kategori',
                  onSelect: () => setChosen({ kind: 'category', id: 'new' }),
                },
                {
                  label: 'Ny plantefamilie',
                  onSelect: () => setChosen({ kind: 'family', id: 'new' }),
                },
              ]}
            />
          )
        }
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {categoryFailureText[loadFailure]}
        </FailureBanner>
      )}
      {!loadFailure && (!categories || !plantFamilies) && (
        <Loading text="Henter kategorier og plantefamilier …" />
      )}
      {categories && plantFamilies && (
        <ListDetail
          listLabel="Kategorier og plantefamilier"
          list={
            <ul className="hv-list">
              <ListGroup label="Kategorier" count={categories.length} />
              {categories.length === 0 && <EmptyRow>Ingen kategorier endnu</EmptyRow>}
              {rows('category', categories)}
              <ListGroup label="Plantefamilier" count={plantFamilies.length} />
              {plantFamilies.length === 0 && <EmptyRow>Ingen plantefamilier endnu</EmptyRow>}
              {rows('family', plantFamilies)}
            </ul>
          }
          detail={detail()}
          hint="Vælg en kategori eller plantefamilie for at omdøbe den."
          backLabel="Alle kategorier og plantefamilier"
          onBack={() => setChosen(null)}
        />
      )}
    </section>
  )
}

/** A quiet line in a group that has nothing yet, so the group never looks broken. */
function EmptyRow({ children }: { children: string }) {
  return <li className="app-list-empty">{children}</li>
}

function byName(a: Named, b: Named) {
  return a.name.localeCompare(b.name, 'da', { sensitivity: 'base' })
}
