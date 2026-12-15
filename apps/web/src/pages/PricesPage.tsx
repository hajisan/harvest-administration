import { Lock } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import {
  cropsApi as defaultCropsApi,
  type Category,
  type Crop,
  type CropsApi,
} from '../crops/cropsApi'
import { byCropLabel, cropInSentence, cropLabel } from '../crops/cropText'
import { customersApi as defaultCustomersApi, type CustomersApi } from '../customers/customersApi'
import { failureText } from '../prices/failureText'
import { MissingPrices } from '../prices/MissingPrices'
import { NewPriceForm } from '../prices/NewPriceForm'
import { PricePeriod } from '../prices/PricePeriod'
import { fromWeekInSentence, priceLabel, priceOn, todayIso, weeksLabel } from '../prices/priceText'
import { pricesApi as defaultPricesApi, type CropPrice, type PricesApi } from '../prices/pricesApi'
import { Banner, FailureBanner } from '../ui/Banner'
import { EmptyState } from '../ui/EmptyState'
import { Field } from '../ui/Field'
import { ListDetail } from '../ui/ListDetail'
import { ListGroup, ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader, WeekContext } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import { weekDatesLabel, weekLabel } from '../weeks/dateText'
import { isoWeekOf, parseIsoDay, type Day } from '../weeks/weeks'
import { weighingsApi as defaultWeighingsApi, type WeighingsApi } from '../weighing/weighingsApi'

interface Props {
  /** Replaced in tests. */
  api?: PricesApi
  cropsApi?: CropsApi
  customersApi?: CustomersApi
  weighingsApi?: WeighingsApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

/**
 * The price list (US-PR-01): one default price per kg for every customer, in periods. Gardeners and
 * administrators see it, only administrators set, correct and delete prices. The API enforces the
 * same rule. The crops are listed on the left by category, the chosen crop's prices on the right.
 * Administrators also see the weighings missing a price here and set their price (US-VE-03).
 */
export function PricesPage({
  api = defaultPricesApi,
  cropsApi = defaultCropsApi,
  customersApi = defaultCustomersApi,
  weighingsApi = defaultWeighingsApi,
  today,
}: Props) {
  const { user, sessionEnded } = useAuth()
  const showToast = useToast()
  const day = useMemo(() => today ?? todayIso(), [today])
  const current = useMemo(() => parseIsoDay(day), [day])
  const canEdit = user?.roles.includes('ADMIN') ?? false
  const [crops, setCrops] = useState<Crop[] | null>(null)
  const [categories, setCategories] = useState<Category[]>([])
  const [prices, setPrices] = useState<CropPrice[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [pricesChanged, setPricesChanged] = useState(0)

  const loadPrices = useCallback(async () => {
    const result = await api.list()
    if (result.ok) {
      setPrices(result.value)
      setLoadFailure(null)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setLoadFailure(result.reason)
  }, [api, sessionEnded])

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
        const failed = [cropsResult, categoriesResult, pricesResult].find((result) => !result.ok)
        const reason = failed && !failed.ok ? failed.reason : null
        if (reason === 'session-ended') sessionEnded('session-ended')
        // The lists never answer 409, so a name conflict cannot occur here.
        else if (reason && reason !== 'name-taken') setLoadFailure(reason)
      },
    )
    return () => {
      cancelled = true
    }
  }, [api, cropsApi, sessionEnded])

  const pricesByCrop = useMemo(() => {
    const byCrop = new Map<string, CropPrice[]>()
    for (const price of prices ?? []) {
      byCrop.set(price.cropId, [...(byCrop.get(price.cropId) ?? []), price])
    }
    return byCrop
  }, [prices])

  const groups = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('da')
    const shown = (crops ?? []).filter((crop) =>
      cropLabel(crop).toLocaleLowerCase('da').includes(needle),
    )
    return categories
      .map((category) => ({
        category,
        crops: shown.filter((crop) => crop.categoryId === category.id),
      }))
      .filter((group) => group.crops.length > 0)
  }, [crops, categories, query])

  const selected = crops?.find((crop) => crop.id === selectedId)
  const { weekYear, week } = isoWeekOf(current)

  /** Neighbouring periods change with every change, so the whole list is read again. */
  async function changed(message: string) {
    showToast(message)
    setPricesChanged((count) => count + 1)
    await loadPrices()
  }

  return (
    <main className="app-page">
      <PageHeader
        title="Priser"
        context={
          <WeekContext week={weekLabel(week)} dates={weekDatesLabel(weekYear, week, current)} />
        }
      />
      <div className="app-page-body">
        {!canEdit && (
          <Banner tone="info" icon={Lock}>
            Du kan se priserne. Kun administratorer kan ændre dem.
          </Banner>
        )}
        {canEdit && (
          <MissingPrices
            weighingsApi={weighingsApi}
            pricesApi={api}
            cropsApi={cropsApi}
            customersApi={customersApi}
            current={current}
            reloadKey={pricesChanged}
            onPricesChanged={() => void loadPrices()}
          />
        )}
        {loadFailure && (
          <FailureBanner offline={loadFailure === 'unavailable'}>
            {failureText[loadFailure]}
          </FailureBanner>
        )}
        {!crops && !loadFailure && <Loading text="Henter priserne …" />}
        {crops && crops.length === 0 && (
          <EmptyState title="Ingen afgrøder endnu">
            Priserne sættes pr. afgrøde. En administrator opretter afgrøderne under Indstillinger.
          </EmptyState>
        )}
      </div>

      {crops && crops.length > 0 && prices && (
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
              {groups.map(({ category, crops: inGroup }) => [
                <ListGroup key={category.id} label={category.name} count={inGroup.length} />,
                ...inGroup.map((crop) => {
                  const now = priceOn(pricesByCrop.get(crop.id) ?? [], day)
                  return (
                    <ListRow
                      key={crop.id}
                      title={cropLabel(crop)}
                      sub={now ? weeksLabel(now) : 'Ingen pris'}
                      end={now ? priceLabel(now.pricePerKg) : '–'}
                      selected={crop.id === selectedId}
                      onSelect={() => setSelectedId(crop.id)}
                    />
                  )
                }),
              ])}
            </ul>
          }
          detail={
            selected && (
              <CropPrices
                crop={selected}
                prices={pricesByCrop.get(selected.id) ?? []}
                day={day}
                current={current}
                canEdit={canEdit}
                api={api}
                onChanged={changed}
                onSessionEnded={() => sessionEnded('session-ended')}
              />
            )
          }
          hint="Vælg en afgrøde for at se og sætte dens priser."
          backLabel="Alle afgrøder"
          onBack={() => setSelectedId(null)}
        />
      )}
    </main>
  )
}

interface CropPricesProps {
  crop: Crop
  prices: CropPrice[]
  day: string
  current: Day
  canEdit: boolean
  api: PricesApi
  onChanged(message: string): void
  onSessionEnded(): void
}

/** The chosen crop: a new price for administrators, and its periods with the newest first. */
function CropPrices({
  crop,
  prices,
  day,
  current,
  canEdit,
  api,
  onChanged,
  onSessionEnded,
}: CropPricesProps) {
  const name = cropInSentence(crop)
  const valid = priceOn(prices, day)
  return (
    <section className="app-detail" aria-labelledby="price-crop-heading">
      <h2 id="price-crop-heading" className="title-2">
        {cropLabel(crop)}
      </h2>
      {canEdit && (
        <NewPriceForm
          key={crop.id}
          cropId={crop.id}
          initialYear={current.year}
          save={api.create}
          onSaved={(price) =>
            onChanged(
              `Prisen for ${name} er gemt: ${priceLabel(price.pricePerKg)} ${fromWeekInSentence(price, current)}`,
            )
          }
          onSessionEnded={onSessionEnded}
        />
      )}
      <h3 className="title-3">Prisperioder</h3>
      {prices.length === 0 ? (
        <p className="app-muted">
          Afgrøden har ingen pris endnu. Vejninger får ingen pris, før der er sat en.
        </p>
      ) : (
        <ul className="app-periods">
          {[...prices].reverse().map((price) => (
            <PricePeriod
              key={`${price.id}-${price.validTo ?? ''}-${price.pricePerKg}`}
              price={price}
              cropName={name}
              current={current}
              validToday={price.id === valid?.id}
              canEdit={canEdit}
              changePrice={(pricePerKg) => api.changePrice(price.id, pricePerKg)}
              remove={() => api.remove(price.id)}
              onChanged={onChanged}
              onSessionEnded={onSessionEnded}
            />
          ))}
        </ul>
      )}
    </section>
  )
}
