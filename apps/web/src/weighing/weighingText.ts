import type { Container } from '../containers/containersApi'
import { fractionLabel } from '../containers/fractions'
import type { Crop } from '../crops/cropsApi'
import { cropInSentence } from '../crops/cropText'
import { containerInText } from '../harvestplans/planText'
import type {
  LineFailure,
  LineWeighingFailure,
  ToWeighLine,
} from '../todaysharvest/todaysHarvestApi'
import type { WeighingsFailure } from './weighingsApi'

/** A weight on the scale: at most 100.000 g, the API's limit, so six digits. */
export const MAX_WEIGHT_DIGITS = 6

/** The API's limit on containers on the scale at once. */
export const MAX_CONTAINER_COUNT = 99

const gramsFormat = new Intl.NumberFormat('da-DK', { maximumFractionDigits: 0 })

/** "1.250 g" (docs/design/ui-text.md). */
export function gramsLabel(grams: number): string {
  return `${gramsNumber(grams)} g`
}

/** "1.250", for the weight field, where the unit stands on its own. */
export function gramsNumber(grams: number): string {
  return gramsFormat.format(grams)
}

/** The empty containers on the scale, or none. */
export interface TareChoice {
  container: Pick<Container, 'name' | 'tareGrams'> | null
  count: number
}

export function tareGrams({ container, count }: TareChoice): number {
  return container ? container.tareGrams * count : 0
}

/** "Tara, 3 × deli tub" or "Tara, ingen beholder". */
export function tareLabel({ container, count }: TareChoice): string {
  return container ? `Tara, ${count} × ${containerInText(container)}` : 'Tara, ingen beholder'
}

/** Gross minus tare, or null while no weight has been typed. */
export function netGrams(grossDigits: string, tare: TareChoice): number | null {
  if (grossDigits === '') return null
  return Number(grossDigits) - tareGrams(tare)
}

/** Adds a digit as on a scale's display: no leading zero, and no more digits than the scale has. */
export function typeDigit(digits: string, digit: string): string {
  if (digits.length >= MAX_WEIGHT_DIGITS) return digits
  if (digits === '' && digit === '0') return digits
  return digits + digit
}

export const netNotAboveZeroText = 'Netto skal være over 0 g. Tjek vægt, beholder og antal.'

/** What the user is told when a weighing is not saved. `session-ended` goes to login instead. */
export const failureText: Record<WeighingsFailure, string> = {
  archived:
    'Vejningen er ikke gemt. Afgrøden eller kunden er arkiveret. Vælg en anden under Ny vejning uden bestilling.',
  invalid: 'Vejningen er ikke gemt. Tjek vægt, beholder og antal.',
  'not-found':
    'Vejningen er ikke gemt. Afgrøden, kunden eller beholderen findes ikke længere. Genindlæs siden.',
  forbidden: 'Vejningen er ikke gemt. Kun gartnere kan veje.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable:
    'Vejningen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
}

/** A new attempt to save without a connection (docs/design/ui-text.md). */
export const stillOfflineText = 'Stadig ingen forbindelse.'

/** When today's weighings cannot be read. */
export const loadFailureText: Record<Exclude<WeighingsFailure, 'archived'>, string> = {
  invalid: 'Dagens vejninger kunne ikke hentes. Genindlæs siden.',
  'not-found': 'Dagens vejninger kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun gartnere kan se dagens vejninger.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

/** "2 × kasse", or "Ingen beholder" for a weighing without one, or "–" when it is unknown. */
export function containersText(
  count: number,
  containerId: string | undefined,
  containers: ReadonlyMap<string, Pick<Container, 'name'>>,
): string {
  if (!containerId) return 'Ingen beholder'
  const container = containers.get(containerId)
  return container ? `${count} × ${containerInText(container)}` : '–'
}

/**
 * The badge on a partly weighed line (StatusBadge in the design system): "Vejet 2 af 3" in the
 * ordered container, "Vejet ½ af 3" for half a crate, or "Delvist vejet" when what is weighed
 * cannot be counted in the ordered container (US-VE-04 AC2).
 */
export function partlyWeighedText(line: Pick<ToWeighLine, 'weighed' | 'containerCount'>): string {
  if (line.weighed.numerator <= 0) return 'Delvist vejet'
  return `Vejet ${fractionLabel(line.weighed)} af ${line.containerCount}`
}

/**
 * The number on the scale to start from: what is left of the order in whole containers, at least
 * one. "Bestilt 3, vejet 2" gives 1, and "vejet ½" gives 3.
 */
export function containersLeft(line: Pick<ToWeighLine, 'weighed' | 'containerCount'>): number {
  const { numerator, denominator } = line.weighed
  const left = Math.ceil((line.containerCount * denominator - numerator) / denominator)
  return Math.min(Math.max(left, 1), MAX_CONTAINER_COUNT)
}

/** "Bestilt 3", or "Bestilt 3, vejet 2" under the number on the scale. */
export function orderedCountText(line: Pick<ToWeighLine, 'weighed' | 'containerCount'>): string {
  const ordered = `Bestilt ${line.containerCount}`
  return line.weighed.numerator > 0 ? `${ordered}, vejet ${fractionLabel(line.weighed)}` : ordered
}

/** The leave dialog's title (docs/design/ui-text.md): "3 høstede varer er ikke vejet". */
export function notWeighedTitle(count: number): string {
  return count === 1 ? '1 høstet vare er ikke vejet' : `${count} høstede varer er ikke vejet`
}

/** "Linjen med spinat til Restaurant A", as the close button and its toast name it. */
export function lineInSentence(crop: Crop | undefined, customer: string): string {
  return `Linjen med ${crop ? cropInSentence(crop) : 'afgrøden'} til ${customer}`
}

const lineFailureReason: Record<Exclude<LineWeighingFailure, 'session-ended'>, string> = {
  unavailable: 'Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
  'not-found': 'Køkkenet har annulleret bestillingen, så den er fjernet fra listen.',
  'line-changed': 'Linjen er ændret i mellemtiden, så listen er hentet igen.',
  'line-weighed': 'Linjen er allerede vejet færdig, så listen er hentet igen.',
  forbidden: 'Kun gartnere kan veje.',
  invalid: 'Tjek vægt, beholder og antal.',
}

/** A weighing on a line that was not saved: "Vejningen er ikke gemt. ..." */
export function lineWeighingFailureText(
  reason: Exclude<LineWeighingFailure, 'session-ended'>,
): string {
  return `Vejningen er ikke gemt. ${lineFailureReason[reason]}`
}

const closeFailureReason: Record<Exclude<LineFailure, 'session-ended'>, string> = {
  unavailable: 'Der er ingen forbindelse. Tryk igen, når der er forbindelse.',
  'not-found': 'Køkkenet har annulleret bestillingen, så den er fjernet fra listen.',
  'line-changed': 'Linjen er ændret i mellemtiden, så listen er hentet igen.',
  forbidden: 'Kun gartnere kan afslutte linjer.',
  invalid: 'Genindlæs siden, og prøv igen.',
}

/**
 * Closing or reopening a line that was not saved: "Linjen med spinat til Restaurant A er ikke
 * afsluttet. ..."
 */
export function closeFailureText(
  line: string,
  closed: boolean,
  reason: Exclude<LineFailure, 'session-ended'>,
): string {
  const what = closed ? 'er ikke afsluttet' : 'er stadig afsluttet'
  return `${line} ${what}. ${closeFailureReason[reason]}`
}
