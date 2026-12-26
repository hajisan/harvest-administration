import type { CommonFailure } from '../api/attempt'
import type { Container } from '../containers/containersApi'
import type { Crop } from '../crops/cropsApi'
import { cropInSentence, cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import { containerInText } from '../harvestplans/planText'
import { dayInSentence, weekdayName } from '../weeks/dateText'
import type { Day } from '../weeks/weeks'
import type { HarvestLine, TodaysHarvestFailure } from './todaysHarvestApi'

/** One customer's lines on today's harvest, sorted by crop, with how many are harvested. */
export interface CustomerLines {
  customer: Customer
  lines: HarvestLine[]
  harvested: number
}

/**
 * The day's lines grouped by customer, in the order the customers come from the API (AC1). Within
 * a customer the lines are sorted by crop, so a row never moves when it is marked (ListRow in the
 * design system). Customers without lines are left out.
 */
export function byCustomer(
  lines: readonly HarvestLine[],
  customers: readonly Customer[],
  crops: ReadonlyMap<string, Crop>,
): CustomerLines[] {
  const name = (line: HarvestLine) => {
    const crop = crops.get(line.cropId)
    return crop ? cropLabel(crop) : ''
  }
  return customers.flatMap((customer) => {
    const own = lines
      .filter((line) => line.customerId === customer.id)
      .sort((a, b) => name(a).localeCompare(name(b), 'da'))
    if (own.length === 0) return []
    return [{ customer, lines: own, harvested: own.filter((line) => line.harvested).length }]
  })
}

/** "2 × 1 L kondibøtte", or "–" when the container is unknown. */
export function orderedText(line: HarvestLine, containers: ReadonlyMap<string, Container>): string {
  const container = containers.get(line.containerId)
  return container ? `${line.containerCount} × ${containerInText(container)}` : '–'
}

/**
 * The page without orders: "Køkkenerne har ikke bestilt noget til lørdag. Næste bestilling er til
 * man. 14. dec." Without a next day only the first sentence.
 */
export function noOrdersText(day: Day, nextDay: string | undefined, current: Day = day): string {
  const first = `Køkkenerne har ikke bestilt noget til ${weekdayName(day)}.`
  if (!nextDay) return first
  return sentence(`${first} Næste bestilling er til ${dayInSentence(nextDay, current)}`)
}

/** Ends the text with a full stop, unless it already ends with one, as "14. dec." does. */
function sentence(text: string): string {
  return text.endsWith('.') ? text : `${text}.`
}

export const loadFailureText: Record<Exclude<CommonFailure, 'session-ended'>, string> = {
  invalid: 'Dagens høst kunne ikke hentes. Genindlæs siden.',
  'not-found': 'Dagens høst kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun gartnere kan se dagens høst.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

const markFailureReason: Record<Exclude<TodaysHarvestFailure, 'session-ended'>, string> = {
  unavailable: 'Der er ingen forbindelse. Tryk igen, når der er forbindelse.',
  'not-found': 'Køkkenet har annulleret bestillingen, så den er fjernet fra listen.',
  'day-closed': 'Kun bestillinger til i dag og i går kan markeres.',
  forbidden: 'Kun gartnere kan markere høst.',
  invalid: 'Genindlæs siden, og prøv igen.',
}

const weighedReason = 'Der er vejet på den under Vejning.'

/**
 * A mark the server did not save says what did not happen and what to do now (docs/design/ui-text.md):
 * "Spinat til Restaurant A er ikke markeret som høstet. Der er ingen forbindelse. ..."
 */
export function markFailureText(
  mark: { crop: Crop | undefined; customer: string; harvested: boolean },
  reason: Exclude<TodaysHarvestFailure, 'session-ended'>,
): string {
  const crop = mark.crop ? cropInSentence(mark.crop) : 'afgrøden'
  const what = mark.harvested ? 'er ikke markeret som høstet' : 'er stadig markeret som høstet'
  const sentence = `${crop} til ${mark.customer} ${what}.`
  // The page shows today's lines, so a 409 when undoing the mark means the line has weighings
  // (US-VE-04), not that the day is over.
  const why = !mark.harvested && reason === 'day-closed' ? weighedReason : markFailureReason[reason]
  return `${sentence.charAt(0).toLocaleUpperCase('da')}${sentence.slice(1)} ${why}`
}
