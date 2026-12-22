import { queuedNetGrams, type QueuedWeighing } from '../offline/queuedWeighing'
import type { Halted } from '../offline/weighingQueue'
import { dayInSentence, timeLabel } from '../weeks/dateText'
import type { Weighing } from './weighingsApi'
import { gramsLabel } from './weighingText'

/** "1 vejning", "2 vejninger". */
function weighings(count: number): string {
  return count === 1 ? '1 vejning' : `${count} vejninger`
}

/** Why a weighing on the device is not saved, or its change is not, under «Skal rettes». */
export function rejectionText(entry: QueuedWeighing): string {
  switch (entry.rejection) {
    case 'invalid':
      return 'Tallene blev afvist. Tjek vægt, beholder og antal.'
    case 'not-found':
      return entry.orderLineId
        ? 'Køkkenet har annulleret bestillingen, eller beholderen findes ikke længere.'
        : 'Afgrøden, kunden eller beholderen findes ikke længere.'
    case 'archived':
      return 'Afgrøden eller kunden er arkiveret. Vælg en anden.'
    case 'line-changed':
      return 'Linjen er afsluttet eller ikke længere høstet.'
    case 'line-weighed':
      return 'Linjen er allerede vejet færdig.'
    case 'too-old':
      return 'Den er over 14 dage gammel og kan ikke sendes.'
    case 'change-refused':
      return entry.deleted
        ? 'Vejningen er gemt, men kunne ikke slettes. Kun vejninger fra i dag og i går kan slettes.'
        : 'Vejningen er gemt, men ændringen er ikke. Kun vejninger fra i dag og i går kan rettes.'
    default:
      return 'Serveren kunne ikke gemme den.'
  }
}

/**
 * What is weighed today of the same crop for the same customer, so the gardener can see whether a
 * weighing on a line that is already weighed is the same harvest (AC12). Null when there is nothing.
 */
export function weighedTodayText(
  weighings: readonly Pick<Weighing, 'netGrams' | 'registeredAt'>[],
  mayBeOld: boolean,
): string | null {
  const list = weighings
    .map((each) => `${gramsLabel(each.netGrams)} kl. ${timeLabel(each.registeredAt)}`)
    .join(', ')
  const texts = [
    list && `Vejet i dag: ${list}.`,
    mayBeOld && 'Dagens vejninger kunne ikke hentes, så listen kan være gammel.',
  ].filter(Boolean)
  return texts.length > 0 ? texts.join(' ') : null
}

/** «Rejected because of the line» can be solved by saving the weighing without the order. */
export function canWeighWithoutOrder(entry: QueuedWeighing): boolean {
  return (
    entry.orderLineId !== undefined &&
    (entry.rejection === 'not-found' ||
      entry.rejection === 'line-changed' ||
      entry.rejection === 'line-weighed')
  )
}

/** What the pill in the top bar shows (SyncStatus in the design system). */
export function syncText(connected: boolean, waiting: number, isPhone: boolean): string {
  if (isPhone) return waiting > 0 ? `${waiting} venter` : connected ? 'Sendt' : 'Offline'
  if (!connected) return waiting > 0 ? `Offline, ${waiting} venter` : 'Offline'
  return waiting > 0 ? `${waiting} venter` : 'Alt sendt'
}

/** The pill in whole sentences, for screen readers. */
export function syncLabel(connected: boolean, waiting: number): string {
  const changes = waiting === 1 ? '1 ændring venter' : `${waiting} ændringer venter`
  if (!connected) {
    return waiting > 0
      ? `Ingen forbindelse. ${changes} og sendes automatisk.`
      : 'Ingen forbindelse. Intet venter.'
  }
  return waiting > 0 ? `Forbundet. ${changes} på at blive sendt.` : 'Forbundet. Alt er sendt.'
}

/** The dialog when the session has ended while the gardener works. */
export function loggedOutText(waiting: number): string {
  if (waiting === 0) return 'Log ind igen for at fortsætte.'
  return `${weighings(waiting)} er gemt på enheden og sendes, når du er logget ind.`
}

/** The dialog when the gardener logs out with weighings on the device. */
export function notSentTitle(count: number): string {
  return `${weighings(count)} er ikke sendt`
}

export function notSentText(count: number): string {
  return `${count === 1 ? 'Den' : 'De'} bliver på enheden, til du logger ind her igen.`
}

/** «2 vejninger fra Test Gartner venter på enheden», shown to another user of the device. */
export function ofOthersTitle(name: string, count: number): string {
  return `${weighings(count)} fra ${name} venter på enheden`
}

/** «De sendes, når Test Gartner logger ind her.» */
export function ofOthersSentWhen(name: string, count: number): string {
  return `${count === 1 ? 'Den' : 'De'} sendes, når ${name} logger ind her.`
}

/** «Spinat til Restaurant A, 1.000 g, kl. 10.41», with the date when it is not from today. */
export function ofOthersLine(
  crop: string,
  customer: string,
  entry: Parameters<typeof queuedNetGrams>[0] & Pick<QueuedWeighing, 'weighedOn' | 'registeredAt'>,
  today: string,
): string {
  const day = entry.weighedOn === today ? '' : `${dayInSentence(entry.weighedOn)} `
  return `${crop} til ${customer}, ${gramsLabel(queuedNetGrams(entry))}, ${day}kl. ${timeLabel(entry.registeredAt)}`
}

/** Why nothing is sent although there is a connection. */
export const haltedText: Record<Exclude<Halted, 'session-ended'>, string> = {
  'no-role':
    'Vejningerne kan ikke sendes, fordi du ikke længere har rollen Gartner. De bliver på enheden.',
  'temporary-password':
    'Vejningerne sendes, når du har valgt en ny adgangskode. Log ud, og log ind igen.',
  forbidden:
    'Serveren afviser at modtage vejningerne. De bliver på enheden. Log ud, og log ind igen.',
}

/** A change to a waiting weighing that the device could not store. */
export const notStoredText =
  'Ændringen er ikke gemt, fordi enheden ikke kunne gemme den. Prøv igen.'
