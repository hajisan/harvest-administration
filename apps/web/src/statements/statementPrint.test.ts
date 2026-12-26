import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import { printedPages, provisionalReasons } from './statementPrint'
import { statementRows } from './statementRows'
import type { MonthlyStatement, StatementLine } from './statementsApi'

/** November for Restaurant B. Names and figures are made up. */
function statement(parts: Partial<MonthlyStatement> = {}): MonthlyStatement {
  return {
    customerId: 'restaurant-b',
    customerName: 'Restaurant B',
    month: '2026-11',
    from: '2026-11-01',
    to: '2026-11-30',
    organisationName: 'Testgården',
    lines: [],
    deliveryFeeLines: [],
    deliveryDays: [],
    unweighedLines: [],
    total: {
      weighings: 0,
      netGrams: 0,
      amount: 0,
      missingPriceWeighings: 0,
      missingPriceGrams: 0,
      deliveryFees: 0,
      deliveryFeeAmount: 0,
      unweighedLines: 0,
      unweighedAmount: 0,
    },
    ...parts,
  }
}

const missing = (weighings: number, grams: number) =>
  statement({
    total: {
      ...statement().total,
      missingPriceWeighings: weighings,
      missingPriceGrams: grams,
    },
  })

describe('when the printed statement is provisional (US-MO-02 AC3)', () => {
  it('has no reasons when the month is over and every weighing has a price', () => {
    expect(provisionalReasons(statement(), '2026-12-01')).toEqual([])
  })

  it('says that the month is not over, also on its last day', () => {
    const reason = 'Måneden er ikke slut. Tallene er fra 30. nov. 2026.'
    expect(provisionalReasons(statement(), '2026-11-30')).toEqual([reason])
  })

  it('counts the weighings missing a price, one in the singular', () => {
    expect(provisionalReasons(missing(1, 700), '2026-12-15')).toEqual([
      '1 vejning (0,7 kg) mangler pris og er ikke i beløbet.',
    ])
    expect(provisionalReasons(missing(2, 2_400), '2026-12-15')).toEqual([
      '2 vejninger (2,4 kg) mangler pris og er ikke i beløbet.',
    ])
  })

  it('gives both reasons when both are true', () => {
    expect(provisionalReasons(missing(2, 2_400), '2026-11-15')).toHaveLength(2)
  })
})

function month(count: number, name = (index: number) => `Afgrøde ${index}`) {
  const ids = Array.from({ length: count }, (_, index) => `crop-${String(index).padStart(3, '0')}`)
  const crops = new Map(
    ids.map((id, index): [string, Crop] => [
      id,
      { id, name: name(index), categoryId: 'all', containerIds: [], archived: false },
    ]),
  )
  const lines = ids.map((cropId): StatementLine => ({
    cropId,
    priceStatus: 'PRICED',
    pricePerKg: 100,
    weighings: 1,
    netGrams: 1_000,
    amount: 100,
  }))
  return { lines, rows: statementRows(lines, crops, [{ id: 'all', name: 'Alle' }]) }
}

const LONG_NAME = 'Langbladet vinterportulak til salat, Extra sen selekteret sort med store blade'

describe('the printed statement’s pages (US-MO-02 AC2, AC3)', () => {
  it('AC2: has every line once and in the order of the screen, for up to 150 lines', () => {
    for (let count = 1; count <= 150; count++) {
      const { lines, rows } = month(count)
      const pages = printedPages(statement({ lines }), rows, 'Restaurant B, november 2026', [])
      expect(pages.flat().map((row) => row.key)).toEqual(rows.map((row) => row.key))
      expect(pages.every((page) => page.length > 0)).toBe(true)
    }
  })

  it('AC3: puts fewer lines on a page when long names take two lines or more', () => {
    const short = month(60)
    const long = month(60, () => LONG_NAME)
    const pagesOf = ({ lines, rows }: ReturnType<typeof month>) =>
      printedPages(statement({ lines }), rows, 'Restaurant B, november 2026', [])
    expect(pagesOf(short)).toHaveLength(2)
    expect(pagesOf(long).length).toBeGreaterThan(2)
    expect(pagesOf(long).flat()).toHaveLength(60)
  })

  it('AC3: a statement with reasons has less room on its first page', () => {
    const { lines, rows } = month(60)
    const first = (reasons: string[]) =>
      printedPages(statement({ lines }), rows, 'Restaurant B, november 2026', reasons)[0].length
    expect(first(['Måneden er ikke slut.', 'En vejning mangler pris.'])).toBeLessThan(first([]))
  })

  it('leaves out «Levering» and «Andet» when they have no lines', () => {
    const { lines, rows } = month(1)
    const pages = printedPages(statement({ lines }), rows, 'Restaurant B, november 2026', [])
    expect(pages.flat().filter((row) => row.kind === 'heading')).toEqual([])
  })
})
