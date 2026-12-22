import type { Crop } from '../crops/cropsApi'
import { cropInSentence, cropLabel } from '../crops/cropText'
import type { NewHarvestPlanItem, RejectedCrop } from './harvestPlansApi'

/**
 * A crop as it is added to the plan: status "Ny" and no quantity, also when it has only one
 * container. The kitchens can order it at once, so they must never see a quantity the gardener has
 * not set (decided on US-HL-07).
 */
export function newPlanItem(cropId: string): NewHarvestPlanItem {
  return { cropId, status: 'NEW' }
}

/** "1 afgrøde", "5 afgrøder". */
export function cropCount(count: number): string {
  return count === 1 ? '1 afgrøde' : `${count} afgrøder`
}

/** How many crops a message names before it counts the rest. */
const NAMED = 3

/** "Grønkål", "Grønkål og dild", "Grønkål, dild, spinat og 2 andre". */
function names(crops: readonly Crop[]): string {
  const named = crops
    .slice(0, NAMED)
    .map((crop, i) => (i === 0 ? cropLabel(crop) : cropInSentence(crop)))
  const others = crops.length - named.length
  if (others > 0) return `${named.join(', ')} og ${others === 1 ? '1 anden' : `${others} andre`}`
  const last = named.pop()
  return named.length > 0 ? `${named.join(', ')} og ${last}` : `${last}`
}

/**
 * Why none of the chosen crops were added, with the crops that stopped it and what is left (US-HL-07
 * AC4): "Ingen afgrøder er tilføjet. Grønkål står allerede på høstlisten. De 4 andre er stadig valgt."
 */
export function rejectedText(
  rejected: readonly RejectedCrop[],
  crops: ReadonlyMap<string, Crop>,
  stillChosen: number,
): string {
  const because = (reason: RejectedCrop['reason']) =>
    rejected.flatMap((crop) => (crop.reason === reason ? (crops.get(crop.cropId) ?? []) : []))
  const onPlan = because('ON_PLAN')
  const archived = because('ARCHIVED')
  return [
    'Ingen afgrøder er tilføjet.',
    onPlan.length > 0 && `${names(onPlan)} står allerede på høstlisten.`,
    archived.length > 0 && `${names(archived)} er arkiveret.`,
    stillChosen === 1 && 'Den anden er stadig valgt.',
    stillChosen > 1 && `De ${stillChosen} andre er stadig valgt.`,
  ]
    .filter(Boolean)
    .join(' ')
}
