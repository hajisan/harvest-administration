import type { Container } from '../containers/containersApi'
import { containerInText } from '../harvestplans/planText'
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

/** When today's weighings cannot be read. */
export const loadFailureText: Record<Exclude<WeighingsFailure, 'archived'>, string> = {
  invalid: 'Dagens vejninger kunne ikke hentes. Genindlæs siden.',
  'not-found': 'Dagens vejninger kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun gartnere kan se dagens vejninger.',
  'session-ended': 'Du er blevet logget ud.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
