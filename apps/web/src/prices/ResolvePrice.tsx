import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { cropInSentence, cropLabel } from '../crops/cropText'
import type { Crop } from '../crops/cropsApi'
import { useToast } from '../ui/toastContext'
import { PricePanel, type PanelFailure, type Week } from '../ui/PricePanel'
import { isoWeekOf, parseIsoDay, type Day } from '../weeks/weeks'
import type { WeighingsApi } from '../weighing/weighingsApi'
import {
  aboutWeighing,
  markedFreeText,
  notResolvedText,
  priceNotSavedText,
  priceSavedText,
  validPriceUsedText,
} from './missingPriceText'
import { validPricePerKg as validPriceFor } from './customerPriceText'
import {
  customerPricesApi as defaultCustomerPricesApi,
  type CustomerPricesApi,
} from './customerPricesApi'
import type { PricesApi } from './pricesApi'

/** The weighing missing a price that the panel is for. */
export interface MissingWeighing {
  id: string
  cropId: string
  customerId: string
  weighedOn: string
  netGrams: number
}

interface Props {
  weighing: MissingWeighing
  crop: Crop
  customerName: string
  current: Day
  anchor: HTMLElement | null
  isPhone: boolean
  pricesApi: PricesApi
  /** Replaced in tests. */
  customerPricesApi?: CustomerPricesApi
  weighingsApi: WeighingsApi
  /** After the weighing has a price or is free, or the mark is undone: read the lists again. */
  onResolved(): void
  onClose(): void
}

/**
 * The price panel for one weighing missing a price, wherever it is shown (US-VE-03): on Priser from
 * the list, and on Vejning from the «Mangler pris» badge. Only administrators open it, and the API
 * enforces the same rule.
 */
export function ResolvePrice({
  weighing,
  crop,
  customerName,
  current,
  anchor,
  isPhone,
  pricesApi,
  customerPricesApi = defaultCustomerPricesApi,
  weighingsApi,
  onResolved,
  onClose,
}: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [validPricePerKg, setValidPricePerKg] = useState<number | undefined>(undefined)
  const name = cropLabel(crop)
  const inSentence = cropInSentence(crop)

  // Read when the panel opens, so a price set a moment ago on another device is offered. The
  // customer's own price wins over the price for every customer (US-PR-03). Without both lists the
  // valid price is not known, so it is not offered.
  useEffect(() => {
    let cancelled = false
    void Promise.all([pricesApi.list(), customerPricesApi.list()]).then(
      ([defaults, customerPrices]) => {
        if (cancelled || !defaults.ok || !customerPrices.ok) return
        const ofCrop = <P extends { cropId: string }>(prices: P[]) =>
          prices.filter((price) => price.cropId === weighing.cropId)
        setValidPricePerKg(
          validPriceFor(
            ofCrop(defaults.value),
            ofCrop(customerPrices.value),
            weighing.customerId,
            weighing.weighedOn,
          ),
        )
      },
    )
    return () => {
      cancelled = true
    }
  }, [pricesApi, customerPricesApi, weighing.cropId, weighing.customerId, weighing.weighedOn])

  function done(message: string, undo?: () => void) {
    showToast(message, undo && { label: 'Fortryd', onSelect: undo })
    onResolved()
    onClose()
  }

  async function savePrice(pricePerKg: number, from: Week): Promise<PanelFailure | null> {
    const result = await pricesApi.create({
      cropId: crop.id,
      fromYear: from.weekYear,
      fromWeek: from.week,
      pricePerKg,
    })
    if (result.ok) {
      done(priceSavedText(inSentence, pricePerKg, from, current))
      return null
    }
    if (result.reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    return {
      text: priceNotSavedText(result.reason, name, from.week),
      offline: result.reason === 'unavailable',
    }
  }

  async function markFree(): Promise<PanelFailure | null> {
    const result = await weighingsApi.setFree(weighing.id, true)
    if (result.ok) {
      done(markedFreeText(name), () => {
        void weighingsApi.setFree(weighing.id, false).then((undone) => {
          if (undone.ok) onResolved()
          else if (undone.reason === 'session-ended') sessionEnded('session-ended')
          else showToast(notResolvedText(undone.reason))
        })
      })
      return null
    }
    return notResolved(result.reason)
  }

  async function useValidPrice(): Promise<PanelFailure | null> {
    const result = await weighingsApi.useValidPrice(weighing.id)
    if (result.ok) {
      done(validPriceUsedText(inSentence, result.value.pricePerKg ?? 0))
      return null
    }
    return notResolved(result.reason)
  }

  function notResolved(reason: Parameters<typeof notResolvedText>[0] | 'session-ended') {
    if (reason === 'session-ended') {
      sessionEnded('session-ended')
      return null
    }
    return { text: notResolvedText(reason), offline: reason === 'unavailable' }
  }

  return (
    <PricePanel
      cropName={name}
      cropInSentence={inSentence}
      about={aboutWeighing(customerName, weighing.weighedOn, weighing.netGrams, current)}
      weighingWeek={isoWeekOf(parseIsoDay(weighing.weighedOn))}
      current={current}
      validPricePerKg={validPricePerKg}
      anchor={anchor}
      isPhone={isPhone}
      onSavePrice={savePrice}
      onMarkFree={markFree}
      onUseValidPrice={useValidPrice}
      onClose={onClose}
    />
  )
}
