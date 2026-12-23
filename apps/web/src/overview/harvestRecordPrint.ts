import { cropLabel } from '../crops/cropText'
import { ROW_PADDING, SHEET, TABLE_HEAD, TEXT_LINE, textLines } from '../print/paper'
import { splitIntoPages, type PrintRow } from '../print/printPages'
import type { HarvestRecordCrop, HarvestRecordSection } from './harvestRecordApi'

/** Crops of one category that stand together in a week's table. */
export interface CropGroup {
  category: string
  /** False when the category goes on from the page before, where its name is. */
  startsHere: boolean
  crops: HarvestRecordCrop[]
}

/** The week's crops by category, as the screen shows them in one table. */
export function cropGroups(section: HarvestRecordSection): CropGroup[] {
  return section.categories.map(({ name, crops }) => ({ category: name, startsHere: true, crops }))
}

/* Heights in mm of what only the harvest record has on paper. The rest is in print/paper.ts. */
const CATEGORY = 8
const FARM_LINE = 6.5
const TITLE_LINE = 6.5
const HEAD_SPACING = 4.5
const LAST_LINE = 8
/**
 * Characters on a line in the crop's column, which is narrower when Sunday has a column, and in the
 * farm's line and the title across the sheet.
 */
const CHARACTERS = 28
const CHARACTERS_WITH_SUNDAY = 19
const FARM_CHARACTERS = 80
const TITLE_CHARACTERS = 55

type WeekRow = PrintRow & { category: string; crop?: HarvestRecordCrop }

/**
 * The week's crops, one list per A4 page. Each page has the head, the table's head and one line at
 * the end: the week's total on the last page, and on the others that the week goes on. The room for
 * the taller of the two is taken off every page, so neither can end up on a sheet of its own.
 */
export function printedWeekPages(
  section: HarvestRecordSection,
  head: { farm: string; title: string; withSunday: boolean },
): CropGroup[][] {
  const characters = head.withSunday ? CHARACTERS_WITH_SUNDAY : CHARACTERS
  const rows = section.categories.flatMap(({ name, crops }): WeekRow[] => [
    { category: name, height: CATEGORY, keepWithNext: true },
    ...crops.map((crop) => ({
      category: name,
      crop,
      height: textLines(cropLabel(crop), characters) * TEXT_LINE + ROW_PADDING,
    })),
  ])
  const room =
    SHEET -
    textLines(head.farm, FARM_CHARACTERS) * FARM_LINE -
    textLines(head.title, TITLE_CHARACTERS) * TITLE_LINE -
    HEAD_SPACING -
    TABLE_HEAD -
    LAST_LINE
  return splitIntoPages(rows, { firstPage: room, nextPages: room, total: 0 }).map(groupRows)
}

/** A page's rows as groups. A page that starts with a crop goes on with the category before it. */
function groupRows(rows: readonly WeekRow[]): CropGroup[] {
  const groups: CropGroup[] = []
  for (const { category, crop } of rows) {
    if (!crop) groups.push({ category, startsHere: true, crops: [] })
    else {
      if (groups.length === 0) groups.push({ category, startsHere: false, crops: [] })
      groups[groups.length - 1].crops.push(crop)
    }
  }
  return groups
}
