import { useCallback, useEffect, useState } from 'react'
import type { Customer } from '../customers/customersApi'
import type { DeliveryFeeFailure, DeliveryFeesApi } from './deliveryFeesApi'

/** The customers that get the switch in Vejning: invoiced, active and able to get the fee (AC2, AC8). */
export function chargeableCustomers(customers: readonly Customer[]): Customer[] {
  return customers.filter(
    (customer) => customer.invoiced && customer.deliveryFeeApplies && !customer.archived,
  )
}

type Outcome = { ok: true } | { ok: false; reason: DeliveryFeeFailure }

/**
 * The customers with the delivery fee set on the day, and a change that shows at once and goes back
 * if the API refuses it. `null` until they are loaded, or when they could not be. They are read again
 * when `offline` changes, i.e. when the connection returns (US-OF-02).
 */
export function useDeliveryFees(
  api: DeliveryFeesApi,
  day: string,
  onSessionEnded: () => void,
  offline: boolean,
): {
  setFor: ReadonlySet<string> | null
  loadFailure: DeliveryFeeFailure | null
  change(customerId: string, set: boolean): Promise<Outcome>
} {
  const [setFor, setSetFor] = useState<ReadonlySet<string> | null>(null)
  const [loadFailure, setLoadFailure] = useState<DeliveryFeeFailure | null>(null)

  useEffect(() => {
    let cancelled = false
    void api.setOn(day).then((result) => {
      if (cancelled) return
      if (result.ok) {
        setSetFor(new Set(result.value.map((fee) => fee.customerId)))
        setLoadFailure(null)
      } else if (result.reason === 'session-ended') onSessionEnded()
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, day, onSessionEnded, offline])

  const change = useCallback(
    async (customerId: string, set: boolean): Promise<Outcome> => {
      const toggle = (on: boolean) =>
        setSetFor((current) => {
          const next = new Set(current)
          if (on) next.add(customerId)
          else next.delete(customerId)
          return next
        })
      toggle(set)
      const result = await api.change(customerId, day, set)
      if (result.ok) return { ok: true }
      toggle(!set)
      if (result.reason === 'session-ended') onSessionEnded()
      return { ok: false, reason: result.reason }
    },
    [api, day, onSessionEnded],
  )

  return { setFor, loadFailure, change }
}
