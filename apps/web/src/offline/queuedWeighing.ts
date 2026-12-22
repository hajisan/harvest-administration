import type { LineWeighed } from '../todaysharvest/todaysHarvestApi'
import type { Weighing } from '../weighing/weighingsApi'

/** Who made a registration. Only that user's session sends it, so it is saved in their name. */
export interface Owner {
  id: string
  /** Shown to another user of the same device, who cannot send it. */
  name: string
}

/** Why the server did not save a weighing, so the gardener must do something about it (AC3). */
export type Rejection =
  | 'invalid'
  | 'not-found'
  | 'archived'
  | 'line-changed'
  /** Someone else has weighed the line in full meanwhile (AC12). */
  | 'line-weighed'
  | 'too-old'
  /** The server failed on it several times. It may work later, so it can be sent again. */
  | 'server-error'
  /** The weighing is saved, but the change made to it on the device before that was known is not. */
  | 'change-refused'

/** What the gardener weighed, which can be changed while the weighing is on the device. */
export interface WeighedValues {
  cropId: string
  customerId: string
  containerId?: string
  containerCount?: number
  grossGrams: number
}

/** A weighing kept on the device until the server has it (US-OF-02). Holds no password or token. */
export interface QueuedWeighing extends WeighedValues {
  /** The idempotency key: made with the weighing, and the same in every attempt (US-OF-01). */
  key: string
  owner: Owner
  /** The moment on the device, which the server dates the weighing by. */
  registeredAt: string
  weighedOn: string
  /** The harvested order line it was weighed on, if any. */
  orderLineId?: string
  /** The container's tare when it was weighed, to show the net weight. The server has the last word. */
  tareGramsEach: number
  /**
   * True from just before it is sent until the server has certainly not saved it. The server may
   * then have it already, so a change or a deletion must reach the server too.
   */
  attempted: boolean
  /** Changed on the device after it was sent, so what the server saved may need correcting. */
  edited?: boolean
  /** How many times in a row the server has failed on it. */
  serverErrors: number
  rejection?: Rejection
  /** Deleted on the device after it was sent without an answer: the server must delete it too. */
  deleted?: boolean
}

/**
 * A weighing that left the queue because the server has it, or has deleted it. The answer is
 * missing when another tab sent it, and the line when it is not known how it is now.
 */
export interface Settled {
  key: string
  weighing?: Weighing
  line?: LineWeighed['line']
}

export function queuedNetGrams(
  entry: Pick<QueuedWeighing, 'grossGrams' | 'containerCount' | 'tareGramsEach'>,
): number {
  return entry.grossGrams - (entry.containerCount ?? 0) * entry.tareGramsEach
}

export function sameValues(a: WeighedValues, b: WeighedValues): boolean {
  return (
    a.cropId === b.cropId &&
    a.customerId === b.customerId &&
    a.containerId === b.containerId &&
    (a.containerCount ?? 0) === (b.containerCount ?? 0) &&
    a.grossGrams === b.grossGrams
  )
}
