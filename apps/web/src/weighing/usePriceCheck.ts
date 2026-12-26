import { useCallback, useEffect, useState } from 'react'
import type { CustomerPrice, CustomerPricesApi } from '../prices/customerPricesApi'
import { validPricePerKg } from '../prices/customerPriceText'
import type { CropPrice, PricesApi } from '../prices/pricesApi'

interface PriceLists {
  defaults: CropPrice[]
  ofCustomers: CustomerPrice[]
}

/**
 * Whether a crop has no price for a customer on the day, so Vejning can say so before the weighing
 * is saved (#162). It is only shown: the server looks up the price when the weighing is saved, and
 * its answer decides whether the weighing is missing a price (US-VE-01 AC5). The rule for which
 * price applies is the price panel's `validPricePerKg`, not a new one.
 *
 * Until both price lists are read, or if they cannot be, the answer is no: nothing is said about a
 * price that is not known.
 */
export function usePriceCheck(
  pricesApi: PricesApi,
  customerPricesApi: CustomerPricesApi,
  day: string,
) {
  const [lists, setLists] = useState<PriceLists | null>(null)
  // Counts up to read the lists again, after a price was set on the page.
  const [reads, setReads] = useState(0)

  useEffect(() => {
    let cancelled = false
    void Promise.all([pricesApi.list(), customerPricesApi.list()]).then(
      ([defaults, ofCustomers]) => {
        if (cancelled || !defaults.ok || !ofCustomers.ok) return
        setLists({ defaults: defaults.value, ofCustomers: ofCustomers.value })
      },
    )
    return () => {
      cancelled = true
    }
  }, [pricesApi, customerPricesApi, reads])

  const missesPrice = useCallback(
    (cropId: string, customerId: string) => {
      if (!lists) return false
      const ofCrop = <P extends { cropId: string }>(prices: P[]) =>
        prices.filter((price) => price.cropId === cropId)
      return (
        validPricePerKg(ofCrop(lists.defaults), ofCrop(lists.ofCustomers), customerId, day) ===
        undefined
      )
    },
    [lists, day],
  )
  const reload = useCallback(() => setReads((count) => count + 1), [])
  return { missesPrice, reload }
}
