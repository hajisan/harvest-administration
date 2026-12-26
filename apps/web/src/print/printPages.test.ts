import { describe, expect, it } from 'vitest'
import { splitIntoPages, type PrintRow } from './printPages'

interface Row extends PrintRow {
  id: string
}

const line = (id: string, height = 10): Row => ({ id, height })
const heading = (id: string): Row => ({ id, height: 10, keepWithNext: true })
const lines = (count: number) => Array.from({ length: count }, (_, index) => line(`${index + 1}`))
const ids = (pages: Row[][]) => pages.map((page) => page.map((row) => row.id))

/** Room for 5 rows on the first page and 6 on the next ones, and a total as tall as a row. */
const room = { firstPage: 50, nextPages: 60, total: 10 }

describe('splitting a printed table into pages (US-MO-02 AC3)', () => {
  it('keeps everything on one page when the lines and the total fit exactly', () => {
    expect(ids(splitIntoPages(lines(4), room))).toEqual([['1', '2', '3', '4']])
  })

  it('AC3: moves the last line along when only the total does not fit, so it never stands alone', () => {
    expect(ids(splitIntoPages(lines(5), room))).toEqual([['1', '2', '3', '4'], ['5']])
  })

  it('AC3: does the same on a later page', () => {
    expect(ids(splitIntoPages(lines(11), room))).toEqual([
      ['1', '2', '3', '4', '5'],
      ['6', '7', '8', '9', '10'],
      ['11'],
    ])
  })

  it('moves a heading to the next page with its first line', () => {
    const rows = [...lines(4), heading('Levering'), line('fee')]
    expect(ids(splitIntoPages(rows, room))).toEqual([
      ['1', '2', '3', '4'],
      ['Levering', 'fee'],
    ])
  })

  it('moves the heading too when its only line goes along with the total', () => {
    const rows = [...lines(3), heading('Andet'), line('flowers')]
    expect(ids(splitIntoPages(rows, room))).toEqual([
      ['1', '2', '3'],
      ['Andet', 'flowers'],
    ])
  })

  it('makes room for lines that are taller', () => {
    const rows = [line('1'), line('2', 30), line('3', 20), line('4')]
    expect(ids(splitIntoPages(rows, room))).toEqual([
      ['1', '2'],
      ['3', '4'],
    ])
  })

  it('never loses a line or makes an empty page, also when a line is taller than a page', () => {
    const rows = [line('tall', 500), line('2')]
    expect(ids(splitIntoPages(rows, room))).toEqual([['tall'], ['2']])
    expect(ids(splitIntoPages([line('only', 500)], room))).toEqual([['only']])
  })

  it('AC2: has every line once and in order, for every number of lines', () => {
    for (let count = 0; count <= 80; count++) {
      const pages = splitIntoPages(lines(count), room)
      expect(pages.flat().map((row) => row.id)).toEqual(lines(count).map((row) => row.id))
      if (count > 0) expect(pages.every((page) => page.length > 0)).toBe(true)
    }
  })
})
