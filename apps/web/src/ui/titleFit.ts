/** The title's font size on a phone and whether the actions have moved to the row under it. */
export interface TitleFit {
  size: number
  actionsBelow: boolean
  /** The header's width when the actions moved down. They move back once it is wider. */
  movedAtWidth: number
}

export const FULL_TITLE: TitleFit = { size: 26, actionsBelow: false, movedAtWidth: 0 }
const SMALLEST_TITLE_SIZE = 17

export interface TitleMeasure {
  /** The title's text width at the size it has now. */
  textWidth: number
  /** The font size it has now. */
  size: number
  /** The width the title and the context line have to stand in. */
  room: number
  /** The context line's width. It is never made smaller, and the date is never hidden. */
  contextWidth: number
  headerWidth: number
  hasActions: boolean
}

/**
 * The largest whole font size from 26 down to 17 px at which the title fits in its room. The text
 * width follows the font size, so it is worked out from one measure. When even 17 px is too wide,
 * or the context line does not fit whole, the actions move to the row under the header, and back
 * when the header gets wider.
 */
export function fitTitle(fit: TitleFit, measure: TitleMeasure): TitleFit {
  const { textWidth, size, room, contextWidth, headerWidth, hasActions } = measure
  if (fit.actionsBelow && headerWidth > fit.movedAtWidth) return { ...FULL_TITLE }
  // One pixel of slack, because text is not drawn to exactly its computed width.
  const fitting = Math.floor(((room - 1) * size) / textWidth)
  const next = Math.max(SMALLEST_TITLE_SIZE, Math.min(FULL_TITLE.size, fitting))
  const crowded = fitting < SMALLEST_TITLE_SIZE || contextWidth > room
  if (crowded && hasActions && !fit.actionsBelow) {
    return { size: next, actionsBelow: true, movedAtWidth: headerWidth }
  }
  return { ...fit, size: next }
}
