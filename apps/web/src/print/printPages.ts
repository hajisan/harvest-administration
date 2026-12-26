/** A row of a printed table, with what splitting it into pages needs to know. */
export interface PrintRow {
  /** How tall the row is on paper in mm, estimated from its text. */
  height: number
  /** A heading that must not be the last row on a page. */
  keepWithNext?: boolean
}

/** The room for rows on a sheet in mm, when its head and the table's head have been counted. */
export interface PageRoom {
  firstPage: number
  nextPages: number
  /** The table's total, which stands after the last row and never on a page without one. */
  total: number
}

/**
 * Splits a table's rows into one list per printed page, so each page can be a table of its own with
 * its own head. The browsers cannot do it alike: Safari does not repeat a table's head on the next
 * page, and Chromium repeats its foot, the total, on every page.
 *
 * The heights are estimates, so the room should be smaller than the sheet. A page that still turns
 * out too long runs onto one more sheet, and no row is ever left out.
 */
export function splitIntoPages<Row extends PrintRow>(
  rows: readonly Row[],
  room: PageRoom,
): Row[][] {
  const pages: Row[][] = [[]]
  let used = 0
  const roomOnPage = () => (pages.length === 1 ? room.firstPage : room.nextPages)

  /** Starts a page with the last `count` rows of the page before, and the headings over them. */
  function startPage(count: number) {
    const page = pages[pages.length - 1]
    let from = page.length - count
    while (from > 0 && page[from - 1].keepWithNext) from--
    // The page before would be empty.
    if (from <= 0) return
    const moved = page.splice(from)
    pages.push(moved)
    used = heightOf(moved)
  }

  for (const row of rows) {
    if (used + row.height > roomOnPage()) startPage(0)
    pages[pages.length - 1].push(row)
    used += row.height
  }
  if (used + room.total > roomOnPage()) startPage(1)
  return pages
}

function heightOf(rows: readonly PrintRow[]): number {
  return rows.reduce((sum, row) => sum + row.height, 0)
}
