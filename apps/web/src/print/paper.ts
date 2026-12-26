/*
 * What the printed documents share when they count how much a page holds, in mm and for the sizes in
 * the print rules in index.css. An A4 sheet has 273 mm inside the 12 mm margins. The pages are filled
 * to 240 mm, and text is counted as wrapping early, because Safari prints everything about 7 % larger
 * on a Mac and may have larger margins and a header and footer on an iPad or iPhone.
 */
export const SHEET = 240
/** A line of text in a table, and the space over and under a row's text. */
export const TEXT_LINE = 4.2
export const ROW_PADDING = 2.3
export const TABLE_HEAD = 6

/** How many lines a text takes with this many characters on each. */
export function textLines(text: string, characters: number): number {
  return Math.max(1, Math.ceil(text.length / characters))
}
