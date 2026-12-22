import { cropNames, NAMED } from '../crops/cropNames'
import type { Crop } from '../crops/cropsApi'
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
    onPlan.length > 0 && `${cropNames(onPlan, { most: NAMED })} står allerede på høstlisten.`,
    archived.length > 0 && `${cropNames(archived, { most: NAMED })} er arkiveret.`,
    stillChosen === 1 && 'Den anden er stadig valgt.',
    stillChosen > 1 && `De ${stillChosen} andre er stadig valgt.`,
  ]
    .filter(Boolean)
    .join(' ')
}
