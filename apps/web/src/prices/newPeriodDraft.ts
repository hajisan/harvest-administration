import type { Crop } from '../crops/cropsApi'
import { addDays, daysOfWeek, isoDay, isoWeekOf } from '../weeks/weeks'
import { parsePrice, priceLabel, priceOn } from './priceText'
import type { CropPrice } from './pricesApi'

/** One crop in the copy: the price it has the day before the new period starts. */
export interface DraftLine {
  crop: Crop
  source: CropPrice
  /** The copied price ends the day before the new period, so the crop would be left without one. */
  endsBefore: boolean
}

/**
 * The previous period copied to a new one from Monday of a week (US-PR-06). Only crops with a
 * price the day before are copied. A crop that already has a price from that Monday is left out:
 * a second price from the same day is an overlap (US-PR-01 AC3).
 */
export interface PeriodDraft {
  /** Monday of the new period's week, as an ISO date. */
  firstDay: string
  /** The ISO week the new period starts in. */
  fromWeek: number
  /** The ISO week the copied prices are valid in: the week before. */
  sourceWeek: number
  lines: DraftLine[]
  withoutPrice: Crop[]
  alreadyPriced: Crop[]
}

/**
 * What happens to a crop when the period is saved:
 * - `continues`: the price is unchanged and valid after the start, so it is left as it is.
 * - `changed`: a new price from the start.
 * - `ends`: unchanged, but the price ends the day before, so it is copied to keep the crop priced.
 * - `invalid`: the typed price cannot be read.
 */
export type LineState = 'continues' | 'changed' | 'ends' | 'invalid'

/** Copies the prices valid the day before Monday of the week to a draft for a new period. */
export function periodDraft(
  crops: readonly Crop[],
  prices: readonly CropPrice[],
  fromYear: number,
  fromWeek: number,
): PeriodDraft {
  const monday = daysOfWeek(fromYear, fromWeek).monday
  const firstDay = isoDay(monday)
  const dayBefore = addDays(monday, -1)
  const draft: PeriodDraft = {
    firstDay,
    fromWeek,
    sourceWeek: isoWeekOf(dayBefore).week,
    lines: [],
    withoutPrice: [],
    alreadyPriced: [],
  }
  for (const crop of crops) {
    const ofCrop = prices.filter((price) => price.cropId === crop.id)
    const source = priceOn(ofCrop, isoDay(dayBefore))
    if (ofCrop.some((price) => price.validFrom === firstDay)) draft.alreadyPriced.push(crop)
    else if (source) {
      const endsBefore = source.validTo !== undefined && source.validTo < firstDay
      draft.lines.push({ crop, source, endsBefore })
    } else draft.withoutPrice.push(crop)
  }
  return draft
}

/** The state of a line with the price typed for it, or with the copied price when none is typed. */
export function lineState(line: DraftLine, typed: string | undefined): LineState {
  if (typed === undefined) return line.endsBefore ? 'ends' : 'continues'
  const price = parsePrice(typed)
  if (price === null) return 'invalid'
  if (price !== line.source.pricePerKg) return 'changed'
  return line.endsBefore ? 'ends' : 'continues'
}

/** Line 2 of a crop's row: what happens to its price, e.g. «Ændret fra 12 kr. pr. kg». */
export function lineStateText(line: DraftLine, state: LineState): string {
  const copied = priceLabel(line.source.pricePerKg)
  switch (state) {
    case 'continues':
      return `Fortsætter, ${copied}`
    case 'changed':
      return `Ændret fra ${copied}`
    case 'ends':
      return `Slutter uge ${line.source.toWeek}, kopieres`
    case 'invalid':
      return 'Prisen kan ikke læses'
  }
}

/** A price to save in the new period. */
export interface PeriodPrice {
  cropId: string
  pricePerKg: number
}

/**
 * The prices to save: the changed ones and those whose price ends the day before. An unchanged
 * price that continues is left alone, so its period is not split.
 */
export function pricesToSave(
  lines: readonly DraftLine[],
  typed: Readonly<Record<string, string>>,
): PeriodPrice[] {
  return lines.flatMap((line) => {
    const state = lineState(line, typed[line.crop.id])
    if (state !== 'changed' && state !== 'ends') return []
    const text = typed[line.crop.id]
    const pricePerKg = text === undefined ? line.source.pricePerKg : parsePrice(text)!
    return [{ cropId: line.crop.id, pricePerKg }]
  })
}

/** «Gem 5 priser fra uge 30», «Gem 1 pris fra uge 30». */
export function saveLabel(count: number, week: number): string {
  return `Gem ${count} ${count === 1 ? 'pris' : 'priser'} fra uge ${week}`
}

/** «5 priser er gemt fra uge 30». */
export function savedText(count: number, week: number): string {
  return `${count} ${count === 1 ? 'pris er' : 'priser er'} gemt fra uge ${week}`
}

/** «3 afgrøder», «1 afgrøde». */
function cropsCount(count: number): string {
  return `${count} ${count === 1 ? 'afgrøde' : 'afgrøder'}`
}

/**
 * The crops that are not copied and why, in one sentence, or null when every crop is copied:
 * «4 afgrøder har ingen pris i uge 51, og 3 har allerede en pris fra uge 52. De kommer ikke med.»
 */
export function leftOutText({
  withoutPrice,
  alreadyPriced,
  sourceWeek,
  fromWeek,
}: PeriodDraft): string | null {
  const parts: string[] = []
  if (withoutPrice.length > 0) {
    parts.push(`${cropsCount(withoutPrice.length)} har ingen pris i uge ${sourceWeek}`)
  }
  if (alreadyPriced.length > 0) {
    const who = parts.length > 0 ? String(alreadyPriced.length) : cropsCount(alreadyPriced.length)
    parts.push(`${who} har allerede en pris fra uge ${fromWeek}`)
  }
  if (parts.length === 0) return null
  const count = withoutPrice.length + alreadyPriced.length
  return `${parts.join(', og ')}. ${count === 1 ? 'Den kommer' : 'De kommer'} ikke med.`
}
