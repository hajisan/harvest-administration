import { addDays, isoDay, isoWeekOf, parseIsoDay } from '../weeks/weeks'
import type { HarvestRecord, HarvestRecordCrop, HarvestRecordSection } from './harvestRecordApi'

/** A name of 88 characters, which takes several lines on paper. */
export const LONG_NAME = {
  name: 'Langbladet vinterportulak til salat nummer 12',
  variety: 'Extra sen selekteret sort med store blade',
}

/**
 * A made-up week for the tests of the harvest record: one crop per number in `crops`, one category
 * per list, each crop weighed on two days with different weights, so a row that is lost, doubled or
 * moved shows.
 */
export function madeUpWeek({
  monday = '2026-03-02',
  customer = 'Restaurant A',
  crops,
  withSunday = false,
  longNames = false,
}: {
  monday?: string
  customer?: string
  crops: readonly number[]
  withSunday?: boolean
  longNames?: boolean
}): HarvestRecordSection {
  const first = parseIsoDay(monday)
  const { weekYear, week } = isoWeekOf(first)
  let number = 0
  const categories = crops.map((count, index) => {
    const own = Array.from({ length: count }, (): HarvestRecordCrop => {
      number++
      const days = [number % 3, withSunday && number % 5 === 0 ? 6 : 3 + (number % 3)].map(
        (day, entry) => ({
          day: isoDay(addDays(first, day)),
          netGrams: 100 * number + week + entry,
        }),
      )
      return {
        cropId: `crop-${number}`,
        ...(longNames ? LONG_NAME : { name: `Prøve ${number}` }),
        days,
        netGrams: sum(days),
      }
    })
    return { name: `Kategori ${index + 1}`, crops: own, netGrams: sum(own) }
  })
  return {
    weekYear,
    week,
    monday,
    customerId: customer,
    customerName: customer,
    categories,
    netGrams: sum(categories),
  }
}

/** A whole year of made-up weeks for two customers, with short and long weeks and a few Sundays. */
export function madeUpYear(): HarvestRecordSection[] {
  const firstMonday = parseIsoDay('2026-01-05')
  return Array.from({ length: 51 }, (_, index) => index).flatMap((index) =>
    ['Restaurant A', 'Restaurant B'].map((customer, second) =>
      madeUpWeek({
        monday: isoDay(addDays(firstMonday, index * 7)),
        customer,
        crops: [1 + (index % 9), 1 + ((index * 7) % 16), 1 + ((index + second * 11) % 14)],
        withSunday: index % 10 === 0,
        longNames: index % 13 === 5,
      }),
    ),
  )
}

export function madeUpRecord(sections: HarvestRecordSection[]): HarvestRecord {
  return {
    from: '2026-01-01',
    to: '2026-12-31',
    madeOn: '2026-12-18',
    organisationName: 'Testgården',
    organicCertNumber: '12345',
    customers: [],
    netGrams: sum(sections),
    sections,
  }
}

function sum(parts: readonly { netGrams: number }[]): number {
  return parts.reduce((total, part) => total + part.netGrams, 0)
}
