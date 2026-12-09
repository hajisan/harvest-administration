import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { NameList } from '../crops/NameList'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type CropsApi,
  type CropsFailure,
  type PlantFamily,
} from '../crops/cropsApi'
import { categoryFailureText, plantFamilyFailureText } from '../crops/failureText'

interface Props {
  /** Replaced in tests. */
  api?: CropsApi
}

/** Administration: the categories and plant families crops are grouped in (US-MD-01, AC4). */
export function CropGroupsPage({ api = defaultCropsApi }: Props) {
  const { sessionEnded } = useAuth()
  const [categories, setCategories] = useState<Category[] | null>(null)
  const [plantFamilies, setPlantFamilies] = useState<PlantFamily[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CropsFailure | null>(null)

  useEffect(() => {
    let cancelled = false
    Promise.all([api.listCategories(), api.listPlantFamilies()]).then(([cats, families]) => {
      if (cancelled) return
      if (cats.ok && families.ok) {
        setCategories(cats.value)
        setPlantFamilies(families.value)
        return
      }
      const reason = !cats.ok ? cats.reason : !families.ok ? families.reason : 'unavailable'
      if (reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  const onSessionEnded = () => sessionEnded('session-ended')

  return (
    <section aria-labelledby="crop-groups-heading">
      <h2 id="crop-groups-heading">Kategorier og plantefamilier</h2>
      {loadFailure && (
        <p role="alert" className="alert">
          {categoryFailureText[loadFailure]}
        </p>
      )}
      {!loadFailure && (!categories || !plantFamilies) && <p className="loading">Indlæser …</p>}
      {categories && plantFamilies && (
        <div className="name-lists">
          <NameList
            title="Kategorier"
            singular="kategori"
            items={categories}
            failureText={categoryFailureText}
            create={api.createCategory}
            rename={api.renameCategory}
            onChanged={setCategories}
            onSessionEnded={onSessionEnded}
          />
          <NameList
            title="Plantefamilier"
            singular="plantefamilie"
            items={plantFamilies}
            failureText={plantFamilyFailureText}
            create={api.createPlantFamily}
            rename={api.renamePlantFamily}
            onChanged={setPlantFamilies}
            onSessionEnded={onSessionEnded}
          />
        </div>
      )}
    </section>
  )
}
