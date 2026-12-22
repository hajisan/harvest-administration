import { queuedNetGrams, type QueuedWeighing } from '../offline/queuedWeighing'
import type { ToWeighLine } from '../todaysharvest/todaysHarvestApi'
import type { Weighing } from './weighingsApi'

/**
 * A line with the weighings that wait on the device added, so the gardener sees what is left
 * without the server (US-OF-02). Only containers of the ordered kind count here. How others count is
 * the server's rule (D9 in docs/design/data-model.md), so the line stays on the list until it
 * answers.
 */
export function withQueued(line: ToWeighLine, queued: readonly QueuedWeighing[]): ToWeighLine {
  const onLine = queued.filter((entry) => entry.orderLineId === line.id)
  if (onLine.length === 0) return line
  const count = onLine
    .filter((entry) => entry.containerId === line.containerId)
    .reduce((sum, entry) => sum + (entry.containerCount ?? 0), 0)
  const weighed = {
    numerator: line.weighed.numerator + count * line.weighed.denominator,
    denominator: line.weighed.denominator,
  }
  return {
    ...line,
    weighed,
    state:
      weighed.numerator >= line.containerCount * weighed.denominator ? 'WEIGHED' : 'PARTLY_WEIGHED',
    weighings: [
      ...line.weighings,
      ...onLine.map((entry) => ({
        id: entry.key,
        containerId: entry.containerId,
        containerCount: entry.containerCount ?? 0,
        netGrams: queuedNetGrams(entry),
        createdAt: entry.registeredAt,
        registeredAt: entry.registeredAt,
      })),
    ],
  }
}

/**
 * A weighing on the device in the shape of a saved one, so it opens to be corrected the same way.
 * Its price is not known before the server has it, so it never says «Mangler pris».
 */
export function asWeighing(entry: QueuedWeighing): Weighing {
  return {
    id: entry.key,
    cropId: entry.cropId,
    customerId: entry.customerId,
    weighedOn: entry.weighedOn,
    containerId: entry.containerId,
    containerCount: entry.containerCount ?? 0,
    tareGramsEach: entry.tareGramsEach,
    grossGrams: entry.grossGrams,
    netGrams: queuedNetGrams(entry),
    priceStatus: 'PRICED',
    amount: 0,
    createdAt: entry.registeredAt,
    registeredAt: entry.registeredAt,
    cropAndCustomerFixed: entry.orderLineId !== undefined,
  }
}

/** Newest first, as the API orders the day's weighings. */
export function newestFirst(a: { registeredAt: string }, b: { registeredAt: string }): number {
  return Date.parse(b.registeredAt) - Date.parse(a.registeredAt)
}
