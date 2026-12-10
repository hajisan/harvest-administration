import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { cropsApi as defaultCropsApi, type Crop, type CropsApi } from '../crops/cropsApi'
import { byCropLabel, cropLabel } from '../crops/cropText'
import { failureText } from '../prices/failureText'
import { NewPriceForm } from '../prices/NewPriceForm'
import { PricePeriod } from '../prices/PricePeriod'
import { priceLabel, priceOn, todayIso } from '../prices/priceText'
import { pricesApi as defaultPricesApi, type CropPrice, type PricesApi } from '../prices/pricesApi'

interface Props {
  /** Replaced in tests. */
  api?: PricesApi
  cropsApi?: CropsApi
  /** Today as an ISO date. Replaced in tests, so they do not depend on today's date. */
  today?: string
}

/**
 * The price list (US-PR-01): one default price per kg for every customer, in periods. Gardeners and
 * administrators see it, only administrators set, correct and delete prices. The API enforces the
 * same rule. On a phone the list and the chosen crop are shown one at a time.
 */
export function PricesPage({ api = defaultPricesApi, cropsApi = defaultCropsApi, today }: Props) {
  const { user, sessionEnded } = useAuth()
  const day = useMemo(() => today ?? todayIso(), [today])
  const canEdit = user?.roles.includes('ADMIN') ?? false
  const [crops, setCrops] = useState<Crop[] | null>(null)
  const [prices, setPrices] = useState<CropPrice[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CommonFailure | null>(null)
  const [query, setQuery] = useState('')
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [notice, setNotice] = useState<string | null>(null)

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
    Promise.all([cropsApi.listCrops(false), api.list()]).then(([cropsResult, pricesResult]) => {
      if (cancelled) return
      if (cropsResult.ok && pricesResult.ok) {
        setCrops([...cropsResult.value].sort(byCropLabel))
        setPrices(pricesResult.value)
        return
      }
      const reason = !cropsResult.ok
        ? cropsResult.reason
        : !pricesResult.ok
          ? pricesResult.reason
          : null
      if (reason === 'session-ended') sessionEnded('session-ended')
      // The crop list never answers 409, so a name conflict cannot occur here.
      else if (reason && reason !== 'name-taken') setLoadFailure(reason)
    })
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

  const shownCrops = useMemo(() => {
    const needle = query.trim().toLocaleLowerCase('da')
    return (crops ?? []).filter((crop) => cropLabel(crop).toLocaleLowerCase('da').includes(needle))
  }, [crops, query])

  const selected = crops?.find((crop) => crop.id === selectedId)

  /** Neighbouring periods change with every change, so the whole list is read again. */
  async function changed(message: string) {
    setNotice(message)
    await loadPrices()
  }

  const loading = (!crops || !prices) && !loadFailure

  return (
    <main className="prices-page" data-crop-chosen={selected ? 'true' : 'false'}>
      <h1>Priser</h1>
      {!canEdit && <p className="notice">Du kan se priserne. Kun administratorer kan ændre dem.</p>}
      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {loading && <p className="loading">Indlæser …</p>}

      {crops && prices && (
        <div className="prices-layout">
          <section className="price-crops" aria-label="Afgrøder">
            <label className="field">
              <span>Søg afgrøde</span>
              <input
                type="search"
                autoComplete="off"
                value={query}
                onChange={(event) => setQuery(event.target.value)}
              />
            </label>
            {crops.length === 0 && <p>Der er ingen afgrøder endnu.</p>}
            <ul className="price-crop-list">
              {shownCrops.map((crop) => {
                const current = priceOn(pricesByCrop.get(crop.id) ?? [], day)
                return (
                  <li key={crop.id}>
                    <button
                      type="button"
                      className="price-crop"
                      aria-pressed={crop.id === selectedId}
                      onClick={() => {
                        setNotice(null)
                        setSelectedId(crop.id)
                      }}
                    >
                      <strong>{cropLabel(crop)}</strong>
                      <span>{current ? priceLabel(current.pricePerKg) : 'Ingen pris'}</span>
                    </button>
                  </li>
                )
              })}
            </ul>
          </section>

          {selected ? (
            <section className="panel price-detail" aria-labelledby="price-crop-heading">
              <button
                type="button"
                className="button back-to-crops"
                onClick={() => setSelectedId(null)}
              >
                ‹ Alle afgrøder
              </button>
              <h2 id="price-crop-heading">{cropLabel(selected)}</h2>
              {notice && (
                <p role="status" className="notice">
                  {notice}
                </p>
              )}
              {canEdit && (
                <NewPriceForm
                  key={selected.id}
                  cropId={selected.id}
                  initialYear={Number(day.slice(0, 4))}
                  save={api.create}
                  onSaved={(price) =>
                    changed(
                      `${cropLabel(selected)}: ${priceLabel(price.pricePerKg)} fra uge ${price.fromWeek}, ${price.fromYear}.`,
                    )
                  }
                  onSessionEnded={() => sessionEnded('session-ended')}
                />
              )}
              <h3>Prisperioder</h3>
              <PricePeriods
                prices={pricesByCrop.get(selected.id) ?? []}
                day={day}
                canEdit={canEdit}
                api={api}
                onChanged={changed}
                onSessionEnded={() => sessionEnded('session-ended')}
              />
            </section>
          ) : (
            <p className="price-hint">Vælg en afgrøde for at se og sætte dens priser.</p>
          )}
        </div>
      )}
    </main>
  )
}

interface PeriodsProps {
  prices: CropPrice[]
  day: string
  canEdit: boolean
  api: PricesApi
  onChanged(message: string): void
  onSessionEnded(): void
}

/** The crop's periods, the newest first, because that is the one most often looked at. */
function PricePeriods({ prices, day, canEdit, api, onChanged, onSessionEnded }: PeriodsProps) {
  if (prices.length === 0) {
    return <p>Afgrøden har ingen pris endnu. Vejninger får ingen pris, før der er sat en.</p>
  }
  const current = priceOn(prices, day)
  return (
    <ul className="price-periods">
      {[...prices].reverse().map((price) => (
        <PricePeriod
          key={`${price.id}-${price.validTo ?? ''}-${price.pricePerKg}`}
          price={price}
          current={price.id === current?.id}
          canEdit={canEdit}
          changePrice={(pricePerKg) => api.changePrice(price.id, pricePerKg)}
          remove={() => api.remove(price.id)}
          onChanged={onChanged}
          onSessionEnded={onSessionEnded}
        />
      ))}
    </ul>
  )
}
