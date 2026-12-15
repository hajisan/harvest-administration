import type { CommonFailure } from '../api/attempt'
import { dayInSentence } from '../weeks/dateText'
import type { Day } from '../weeks/weeks'
import { gramsLabel } from '../weighing/weighingText'
import type { ResolveFailure } from '../weighing/weighingsApi'
import { priceLabel } from './priceText'
import type { PricesFailure } from './pricesApi'

/** "1 vejning", "2 vejninger". */
export function weighingsCount(count: number): string {
  return count === 1 ? '1 vejning' : `${count} vejninger`
}

/** The banner on Priser: "3 vejninger mangler pris". */
export function missingTitle(count: number): string {
  return `${weighingsCount(count)} mangler pris`
}

/**
 * A weighing missing a price, in the list and in the price panel: "Restaurant B, tir. 8. dec.,
 * 2.350 g" (US-VE-03 AC1: customer, date and net weight).
 */
export function aboutWeighing(
  customerName: string,
  isoDay: string,
  netGrams: number,
  current: Day,
): string {
  return `${customerName}, ${dayInSentence(isoDay, current)}, ${gramsLabel(netGrams)}`
}

/** "Prisen for pastinak er gemt: 32 kr. pr. kg fra uge 50" (PricePanel in the design system). */
export function priceSavedText(
  cropInSentence: string,
  pricePerKg: number,
  from: { weekYear: number; week: number },
  current: Day,
): string {
  const week =
    from.weekYear === current.year ? `uge ${from.week}` : `uge ${from.week} i ${from.weekYear}`
  return `Prisen for ${cropInSentence} er gemt: ${priceLabel(pricePerKg)} fra ${week}`
}

/** "Pastinak er markeret gratis". */
export function markedFreeText(cropName: string): string {
  return `${cropName} er markeret gratis`
}

/** "Den gældende pris er brugt for pastinak: 35 kr. pr. kg". */
export function validPriceUsedText(cropInSentence: string, pricePerKg: number): string {
  return `Den gældende pris er brugt for ${cropInSentence}: ${priceLabel(pricePerKg)}`
}

/** When a new price is not saved from the panel. `session-ended` goes to login instead. */
export function priceNotSavedText(
  reason: Exclude<PricesFailure, 'session-ended'>,
  cropName: string,
  week: number,
): string {
  switch (reason) {
    case 'overlap':
      return `${cropName} har allerede en pris fra uge ${week}. Brug den, eller vælg en anden uge.`
    case 'unavailable':
      return 'Prisen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.'
    case 'forbidden':
      return 'Prisen er ikke gemt. Kun administratorer kan sætte priser.'
    case 'not-found':
      return 'Prisen er ikke gemt. Afgrøden findes ikke længere. Genindlæs siden.'
    case 'invalid':
      return 'Prisen er ikke gemt. Prisen skal være over 0 med højst to decimaler.'
  }
}

/** When marking free or using the valid price fails. `session-ended` goes to login instead. */
export function notResolvedText(reason: Exclude<ResolveFailure, 'session-ended'>): string {
  switch (reason) {
    case 'not-missing':
      return 'Vejningen mangler ikke længere en pris. Genindlæs siden.'
    case 'unavailable':
      return 'Vejningen er ikke ændret. Der er ingen forbindelse. Prøv igen.'
    case 'forbidden':
      return 'Vejningen er ikke ændret. Kun administratorer kan sætte priser.'
    case 'not-found':
      return 'Vejningen findes ikke længere. Genindlæs siden.'
    case 'invalid':
      return 'Vejningen er ikke ændret. Genindlæs siden.'
  }
}

/** When the list of missing prices cannot be read. */
export const missingLoadFailureText: Record<Exclude<CommonFailure, 'session-ended'>, string> = {
  invalid: 'Vejningerne uden pris kunne ikke hentes. Genindlæs siden.',
  'not-found': 'Vejningerne uden pris kunne ikke hentes. Genindlæs siden.',
  forbidden: 'Kun administratorer kan se vejningerne uden pris.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}
