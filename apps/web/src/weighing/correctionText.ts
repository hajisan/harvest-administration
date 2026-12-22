import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { cropInSentence, cropLabel } from '../crops/cropText'
import { priceLabel } from '../prices/priceText'
import { dateLabel, timeLabel } from '../weeks/dateText'
import { containersText, gramsLabel } from './weighingText'
import type { ChangeFailure, WeighingChange, WeighingValues } from './weighingsApi'

/** What the gardener tried to do with a weighing that was already saved (US-VE-02). */
export type WeighingAction = 'correct' | 'delete' | 'restore'

const notDone: Record<WeighingAction, string> = {
  correct: 'Ændringen er ikke gemt.',
  delete: 'Vejningen er ikke slettet.',
  restore: 'Vejningen er ikke gendannet.',
}

const conflictReason: Record<WeighingAction, string> = {
  correct:
    'Vejningen er slettet i mellemtiden, eller den nye afgrøde eller kunde er arkiveret. Genindlæs siden.',
  delete: 'Den er allerede slettet. Genindlæs siden.',
  restore: 'Linjen er ikke længere høstet, eller vejningen er allerede gendannet.',
}

const commonReason: Record<Exclude<ChangeFailure, 'conflict' | 'session-ended'>, string> = {
  invalid: 'Tjek vægt, beholder og antal.',
  'not-found': 'Vejningen, afgrøden, kunden eller beholderen findes ikke længere. Genindlæs siden.',
  forbidden: 'En gartner kan kun rette vejninger fra i dag og i går.',
  unavailable: 'Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
}

/** "Ændringen er ikke gemt. ...", "Vejningen er ikke slettet. ..." */
export function changeFailureText(
  action: WeighingAction,
  reason: Exclude<ChangeFailure, 'session-ended'>,
): string {
  const why = reason === 'conflict' ? conflictReason[action] : commonReason[reason]
  if (action !== 'correct' && reason === 'unavailable') {
    return `${notDone[action]} Der er ingen forbindelse. Prøv igen, når der er forbindelse.`
  }
  return `${notDone[action]} ${why}`
}

/** "1.250 g spinat til Restaurant A", as the delete dialog and its toast name a weighing. */
export function weighingInSentence(
  netGrams: number,
  crop: Crop | undefined,
  customer: string,
): string {
  return `${gramsLabel(netGrams)} ${crop ? cropInSentence(crop) : 'afgrøden'} til ${customer}`
}

/** «Spinat til Restaurant A», as the toast after «Gem ændring» names it. */
export function correctedText(crop: Crop | undefined, customer: string): string {
  return `Ændringen af ${crop ? cropInSentence(crop) : 'vejningen'} til ${customer} er gemt`
}

/** What the history needs to name crops, customers, containers and people. */
export interface HistoryNames {
  crops: ReadonlyMap<string, Crop>
  customers: ReadonlyMap<string, { name: string }>
  containers: ReadonlyMap<string, Pick<Container, 'name'>>
}

/** One row of a weighing's history: the time and what happened. */
export interface HistoryRow {
  key: string
  /** The moment from the API, for the `time` element. */
  at: string
  time: string
  text: string
}

/**
 * The rows of a weighing's history (US-VE-02 AC3), in order: «Vejet af Test Gartner: 2 × kasse,
 * 2.298 g», «Ændret af …: 2 × kasse, 2.298 g → 1 × kasse, 1.150 g», «Slettet af …» and «Gendannet
 * af …». An update shows only what changed. A change on another day than the weighing's has its
 * date after the name. The times are the server's, so a weighing that waited on the device
 * (US-OF-02) also says when it was made there: «Vejet på enheden 13. dec. kl. 10.41».
 */
export function historyRows(
  changes: readonly WeighingChange[],
  weighedOn: string,
  names: HistoryNames,
  registeredAt?: string,
): HistoryRow[] {
  return changes.map((change, index) => {
    const day = copenhagenDay(change.at)
    const who = day === weighedOn ? change.byName : `${change.byName}, ${dateLabel(day)}`
    return {
      key: `${index}-${change.at}`,
      at: change.at,
      time: timeLabel(change.at),
      text: changeText(change, who, names) + waitedText(change, registeredAt),
    }
  })
}

/** A weighing sent at once reaches the server within seconds, also with a slow connection. */
const SENT_AT_ONCE_MS = 60_000

function waitedText(change: WeighingChange, registeredAt: string | undefined): string {
  if (change.kind !== 'REGISTER' || !registeredAt) return ''
  if (Date.parse(change.at) - Date.parse(registeredAt) < SENT_AT_ONCE_MS) return ''
  return `. Vejet på enheden ${dateLabel(copenhagenDay(registeredAt))} kl. ${timeLabel(registeredAt)}`
}

function changeText(change: WeighingChange, who: string, names: HistoryNames): string {
  switch (change.kind) {
    case 'REGISTER':
      return `Vejet af ${who}${change.after ? `: ${registeredText(change.after, names)}` : ''}`
    case 'UPDATE':
      return `Ændret af ${who}${change.before && change.after ? `: ${differenceText(change.before, change.after, names)}` : ''}`
    case 'DELETE':
      return `Slettet af ${who}`
    case 'RESTORE':
      return `Gendannet af ${who}`
  }
}

function registeredText(values: WeighingValues, names: HistoryNames): string {
  return `${containersText(values.containerCount, values.containerId, names.containers)}, ${gramsLabel(values.netGrams)}`
}

/** The changed parts before and after the arrow, in the same order on both sides. */
function differenceText(
  before: WeighingValues,
  after: WeighingValues,
  names: HistoryNames,
): string {
  const parts: Array<(values: WeighingValues) => string> = []
  if (before.cropId !== after.cropId) parts.push((values) => cropName(values.cropId, names))
  if (before.customerId !== after.customerId) {
    parts.push((values) => names.customers.get(values.customerId)?.name ?? '–')
  }
  if (before.containerId !== after.containerId || before.containerCount !== after.containerCount) {
    parts.push((values) =>
      containersText(values.containerCount, values.containerId, names.containers),
    )
  }
  if (before.netGrams !== after.netGrams) parts.push((values) => gramsLabel(values.netGrams))
  if (before.priceStatus !== after.priceStatus || before.pricePerKg !== after.pricePerKg) {
    parts.push(priceText)
  }
  const side = (values: WeighingValues) => parts.map((part) => part(values)).join(', ')
  return `${side(before)} → ${side(after)}`
}

function cropName(cropId: string, names: HistoryNames): string {
  const crop = names.crops.get(cropId)
  return crop ? cropLabel(crop) : '–'
}

function priceText(values: WeighingValues): string {
  if (values.priceStatus === 'FREE') return 'Gratis'
  if (values.pricePerKg === undefined) return 'Mangler pris'
  return priceLabel(values.pricePerKg)
}

const isoDayFormat = new Intl.DateTimeFormat('en-CA', {
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
  timeZone: 'Europe/Copenhagen',
})

/** The day of a moment in Danish time, as an ISO date. */
function copenhagenDay(instant: string): string {
  return isoDayFormat.format(new Date(instant))
}
