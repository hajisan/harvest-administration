import { describe, expect, it } from 'vitest'
import type { HarvestRecordSection } from './harvestRecordApi'
import { printedWeekPages, type CropGroup } from './harvestRecordPrint'
import { madeUpWeek, madeUpYear } from './harvestRecordTestData'

const FARM = 'Testgården, Økologinummer 12345'

const split = (section: HarvestRecordSection, withSunday = false) =>
  printedWeekPages(section, { farm: FARM, title: 'Restaurant A, uge 10', withSunday })
const cropsOn = (page: CropGroup[]) => page.flatMap((group) => group.crops)
const counts = (pages: CropGroup[][]) => pages.map((page) => cropsOn(page).length)

/** What fits on one page in one category with names on one line. */
const FULL_PAGE = 30

describe('splitting a week of the harvest record into pages (US-OV-05 AC2, #177)', () => {
  it('keeps a week with one crop on one page', () => {
    expect(counts(split(madeUpWeek({ crops: [1] })))).toEqual([1])
  })

  it('keeps a week that fills a page exactly on one page', () => {
    expect(counts(split(madeUpWeek({ crops: [FULL_PAGE] })))).toEqual([FULL_PAGE])
  })

  it('starts a second page with one row more', () => {
    expect(counts(split(madeUpWeek({ crops: [FULL_PAGE + 1] })))).toEqual([FULL_PAGE, 1])
  })

  it('splits 66 crops in several categories over three pages', () => {
    const pages = split(madeUpWeek({ crops: [20, 8, 15, 3, 12, 8] }))
    expect(pages).toHaveLength(3)
    expect(cropsOn(pages.flat())).toHaveLength(66)
  })

  it('never leaves a category alone at the bottom of a page', () => {
    for (let first = 1; first <= 70; first++) {
      const pages = split(madeUpWeek({ crops: [first, 2, 40] }))
      expect(pages.flat().every((group) => group.crops.length > 0)).toBe(true)
    }
  })

  it('names a category once, where it starts, also when it goes on over the page', () => {
    const pages = split(madeUpWeek({ crops: [40] }))
    expect(pages.map((page) => page.map((group) => group.startsHere))).toEqual([[true], [false]])
  })

  it('has fewer crops on a page when their names take several lines, fewest with a Sunday column', () => {
    const [short] = counts(split(madeUpWeek({ crops: [66] })))
    const [long] = counts(split(madeUpWeek({ crops: [66], longNames: true })))
    const [longWithSunday] = counts(split(madeUpWeek({ crops: [66], longNames: true }), true))
    expect(long).toBeLessThan(short)
    expect(longWithSunday).toBeLessThan(long)
  })

  it('makes room for a customer’s name that takes several lines', () => {
    const title = 'Restaurant med et meget langt navn ved havnen og stranden, uge 47'
    const pages = printedWeekPages(madeUpWeek({ crops: [FULL_PAGE] }), {
      farm: FARM,
      title,
      withSunday: false,
    })
    expect(pages).toHaveLength(2)
  })

  it('has every crop once and in order, for every week of a year', () => {
    for (const section of madeUpYear()) {
      for (const withSunday of [true, false]) {
        const pages = split(section, withSunday)
        expect(cropsOn(pages.flat())).toEqual(section.categories.flatMap((each) => each.crops))
      }
    }
  })
})
