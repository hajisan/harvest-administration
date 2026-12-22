import { Tag } from 'lucide-react'
import { useCallback, useEffect, useMemo, useState } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { cropLabel } from '../crops/cropText'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { Customer, CustomersApi } from '../customers/customersApi'
import { useIsPhone } from '../shell/useIsPhone'
import { Banner, FailureBanner } from '../ui/Banner'
import { MissingPriceList, type MissingPriceItem } from '../ui/MissingPriceList'
import type { Day } from '../weeks/weeks'
import type { MissingPriceCrop, WeighingsApi } from '../weighing/weighingsApi'
import {
  aboutWeighing,
  missingLoadFailureText,
  missingTitle,
  weighingsCount,
} from './missingPriceText'
import type { CustomerPricesApi } from './customerPricesApi'
import type { PricesApi } from './pricesApi'
import { ResolvePrice } from './ResolvePrice'
import { Presence } from '../ui/Presence'

interface Props {
  weighingsApi: WeighingsApi
  pricesApi: PricesApi
  /** Replaced in tests. */
  customerPricesApi?: CustomerPricesApi
  cropsApi: CropsApi
  customersApi: CustomersApi
  current: Day
  /** Changes when a price is created on the page, which may give weighings their price (BR-04). */
  reloadKey: number
  /** A price was created here, so the price list must be read again. */
  onPricesChanged(): void
  /**
   * Only the weighings from one ISO day to another, both included, as on Overblik (US-OV-01 AC7).
   * Without it, all of them.
   */
  period?: { from: string; to: string }
  /** Only one customer's weighings, as on Månedsopgørelse (US-MO-01 AC5). Without it, every customer's. */
  customerId?: string
}

interface Loaded {
  missing: MissingPriceCrop[]
  crops: Map<string, Crop>
  customers: Map<string, Customer>
}

/**
 * The weighings missing a price, for administrators on Priser (US-VE-03 AC1 and AC2), for the
 * chosen period on Overblik (US-OV-01 AC7) and for the month and customer on Månedsopgørelse
 * (US-MO-01 AC5): a banner with their number and «Sæt pris», which
 * opens the list grouped by crop. A crop opens the price panel
 * for its oldest weighing, with that weighing's week as «Gælder fra», because one price from a week
 * covers all the crop's weighings from that week on.
 */
export function MissingPrices({
  weighingsApi,
  pricesApi,
  customerPricesApi,
  cropsApi,
  customersApi,
  current,
  reloadKey,
  onPricesChanged,
  period,
  customerId,
}: Props) {
  const { sessionEnded } = useAuth()
  const isPhone = useIsPhone()
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  const [loaded, setLoaded] = useState<Loaded | null>(null)
  const [failure, setFailure] = useState<Exclude<CommonFailure, 'session-ended'> | null>(null)
  const [open, setOpen] = useState<'list' | { cropId: string } | null>(null)

  const fetchMissing = useCallback(
    () =>
      Promise.all([
        weighingsApi.missingPrices(),
        cropsApi.listCrops(true),
        customersApi.list(true),
      ]),
    [weighingsApi, cropsApi, customersApi],
  )

  const show = useCallback(
    ([missing, crops, customers]: Awaited<ReturnType<typeof fetchMissing>>) => {
      if (missing.ok && crops.ok && customers.ok) {
        setLoaded({
          missing: missing.value,
          crops: new Map(crops.value.map((crop) => [crop.id, crop])),
          customers: new Map(customers.value.map((customer) => [customer.id, customer])),
        })
        setFailure(null)
        return
      }
      const failed = [missing, crops, customers].find((result) => !result.ok)
      const reason = failed && !failed.ok ? failed.reason : null
      if (reason === 'session-ended') sessionEnded('session-ended')
      // The lists never answer 409, so a name conflict cannot occur here.
      else if (reason && reason !== 'name-taken') setFailure(reason)
    },
    [sessionEnded],
  )

  useEffect(() => {
    let cancelled = false
    void fetchMissing().then((results) => {
      if (!cancelled) show(results)
    })
    return () => {
      cancelled = true
    }
  }, [fetchMissing, show, reloadKey])

  function reload() {
    void fetchMissing().then(show)
  }

  const from = period?.from
  const to = period?.to
  const missing = useMemo<MissingPriceCrop[]>(() => {
    if (!loaded) return []
    if ((from === undefined || to === undefined) && customerId === undefined) return loaded.missing
    return loaded.missing
      .map((group) => ({
        ...group,
        weighings: group.weighings.filter(
          (weighing) =>
            // ISO days compare as text.
            (from === undefined || weighing.weighedOn >= from) &&
            (to === undefined || weighing.weighedOn <= to) &&
            (customerId === undefined || weighing.customerId === customerId),
        ),
      }))
      .filter((group) => group.weighings.length > 0)
  }, [loaded, from, to, customerId])

  const items = useMemo<MissingPriceItem[]>(() => {
    if (!loaded) return []
    return missing
      .map((group) => {
        const crop = loaded.crops.get(group.cropId)
        return {
          key: group.cropId,
          title: `${crop ? cropLabel(crop) : '–'}, ${weighingsCount(group.weighings.length)}`,
          weighings: group.weighings.map((weighing) => {
            const customer = loaded.customers.get(weighing.customerId)
            const customerName = customer?.name ?? '–'
            return {
              key: weighing.id,
              customer,
              text: aboutWeighing(customerName, weighing.weighedOn, weighing.netGrams, current),
            }
          }),
        }
      })
      .sort((a, b) => a.title.localeCompare(b.title, 'da', { sensitivity: 'base' }))
  }, [loaded, missing, current])

  if (failure) {
    return (
      <FailureBanner offline={failure === 'unavailable'}>
        {missingLoadFailureText[failure]}
      </FailureBanner>
    )
  }
  if (!loaded || missing.length === 0) return null

  const count = missing.reduce((sum, group) => sum + group.weighings.length, 0)
  const chosen =
    open !== null && open !== 'list'
      ? missing.find((group) => group.cropId === open.cropId)
      : undefined
  const chosenCrop = chosen && loaded.crops.get(chosen.cropId)
  const oldest = chosen?.weighings[0]

  return (
    <>
      <Banner
        tone="warn"
        icon={Tag}
        action={
          <button
            type="button"
            className="hv-btn app-banner-action"
            aria-haspopup="dialog"
            onClick={(event) => {
              setAnchor(event.currentTarget)
              setOpen('list')
            }}
          >
            Sæt pris
          </button>
        }
      >
        <b>{missingTitle(count)}</b> De står til 0 kr. på månedsopgørelsen, indtil de får en pris.
      </Banner>
      <Presence>
        {open === 'list' && (
          <MissingPriceList
            items={items}
            anchor={anchor}
            isPhone={isPhone}
            onChoose={(cropId) => setOpen({ cropId })}
            onClose={() => setOpen(null)}
          />
        )}
      </Presence>
      <Presence>
        {chosen && chosenCrop && oldest && (
          <ResolvePrice
            key={oldest.id}
            weighing={{ ...oldest, cropId: chosen.cropId }}
            crop={chosenCrop}
            customerName={loaded.customers.get(oldest.customerId)?.name ?? '–'}
            current={current}
            anchor={anchor}
            isPhone={isPhone}
            pricesApi={pricesApi}
            customerPricesApi={customerPricesApi}
            weighingsApi={weighingsApi}
            onResolved={() => {
              reload()
              onPricesChanged()
            }}
            onClose={() => setOpen(null)}
          />
        )}
      </Presence>
    </>
  )
}
