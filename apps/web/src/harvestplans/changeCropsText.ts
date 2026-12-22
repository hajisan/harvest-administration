import type { Container } from '../containers/containersApi'
import { cropNames, NAMED } from '../crops/cropNames'
import type { Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import { cropCount } from './addCropsText'
import type {
  HarvestPlanItem,
  HarvestPlanItemsChange,
  HarvestPlanItemStatus,
} from './harvestPlansApi'
import { containerInText, harvestsNothing, quantityLabel } from './planText'

/** What a crop is set to, after "Sæt 12 afgrøder" and "12 afgrøder er sat". */
const setTo: Record<HarvestPlanItemStatus, string> = {
  NEW: 'til Ny',
  IN_SEASON: 'i sæson',
  LAST_TIME: 'til Sidste gang',
  PAUSE: 'på pause',
  FINISHED: 'til Slut',
}

function changeInText(
  change: HarvestPlanItemsChange,
  containers: ReadonlyMap<string, Container>,
): string {
  return 'status' in change ? setTo[change.status] : `til ${quantityLabel(change, containers)}`
}

/** The button: "Sæt 12 afgrøder på pause", "Sæt 10 afgrøder til 3 × kasse". */
export function changeButtonText(
  count: number,
  change: HarvestPlanItemsChange,
  containers: ReadonlyMap<string, Container>,
): string {
  return `Sæt ${cropCount(count)} ${changeInText(change, containers)}`
}

/** The confirmation: "12 afgrøder er sat på pause", or the crop's name when it is only one. */
export function changedText(
  changed: readonly Crop[],
  change: HarvestPlanItemsChange,
  containers: ReadonlyMap<string, Container>,
): string {
  const [only, ...others] = changed
  const what = only && others.length === 0 ? cropLabel(only) : cropCount(changed.length)
  return `${what} er sat ${changeInText(change, containers)}`
}

/**
 * Whether the crop can get a quantity in the container, by the same rule as the API: one of the
 * crop's containers, or the one it already has on the plan, even if it has since been unlinked.
 */
export function canUseContainer(crop: Crop, item: HarvestPlanItem, containerId: string): boolean {
  return crop.containerIds.includes(containerId) || item.containerId === containerId
}

/**
 * Before saving, every crop that will be left as it is (AC2): "2 af de valgte kan ikke bruge kasse
 * og ændres ikke: dild og persille."
 */
export function notUsableText(crops: readonly Crop[], container: Container): string {
  return `${crops.length} af de valgte kan ikke bruge ${containerInText(container)} og ændres ikke: ${cropNames(crops, { inside: true })}.`
}

/** After saving, every crop that was left as it is (AC2). */
export function notChangedText(crops: readonly Crop[], container: Container): string {
  return `${cropNames(crops)} kan ikke bruge ${containerInText(container)} og er ikke ændret.`
}

/** None of the chosen crops can use the container, so there is nothing to save. */
export function noneCanUseText(container: Container): string {
  return `Ingen af de valgte afgrøder kan bruge ${containerInText(container)}, så mængden kan ikke gemmes. Vælg en anden beholder.`
}

export const NO_CONTAINERS =
  'Ingen af de valgte afgrøder har beholdere, så mængden kan ikke gemmes. En administrator knytter dem til under Indstillinger, Afgrøder.'

/** The API left every crop as it was, because the container has been unlinked meanwhile. */
export function noneChangedText(container: Container): string {
  return `Ingen afgrøder er ændret. Ingen af dem kan bruge ${containerInText(container)} længere. Vælg en anden beholder.`
}

/** A crop was removed from the plan meanwhile, so none were changed. */
export function removedText(removed: readonly Crop[], stillChosen: number): string {
  return [
    'Ingen afgrøder er ændret.',
    `${cropNames(removed, { most: NAMED })} er fjernet fra høstlisten i mellemtiden.`,
    stillChosen === 1 && 'Den anden er stadig valgt.',
    stillChosen > 1 && `De ${stillChosen} andre er stadig valgt.`,
  ]
    .filter(Boolean)
    .join(' ')
}

/** Whether the change can surprise a kitchen that has ordered: pause, finished and any quantity. */
export function affectsOrders(change: HarvestPlanItemsChange | null): boolean {
  return change !== null && (!('status' in change) || harvestsNothing(change.status))
}

/**
 * How many of the chosen crops are ordered, and what happens to the orders, by the same rule as when
 * one crop is changed: they stand.
 */
export function orderedText(
  ordered: readonly Crop[],
  change: HarvestPlanItemsChange | null,
): string {
  const text = `${ordered.length} af de valgte er bestilt: ${cropNames(ordered, { inside: true, most: NAMED })}.`
  if (!affectsOrders(change) || change === null) return text
  return 'status' in change
    ? `${text} Bestillingerne bliver stående og skal stadig høstes. Køkkenerne kan annullere, men ikke bestille mere.`
    : `${text} Bestillingerne ændres ikke, heller ikke hvis der er bestilt mere end den nye mængde.`
}

export const ORDERS_LOADING = 'Henter, om afgrøderne er bestilt …'

/** Silence would look like «none are ordered», so it says that it is not known. It never stops a save. */
export const ORDERS_UNKNOWN =
  'Det kan ikke ses, om de valgte afgrøder er bestilt. Du kan gemme alligevel. Bestillinger ændres ikke.'

/** The dialog before going to another week with crops chosen. */
export function notChangedTitle(count: number): string {
  return count === 1 ? '1 valgt afgrøde er ikke ændret' : `${count} valgte afgrøder er ikke ændret`
}
