import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import { statementRows } from './statementRows'
import type { StatementLine } from './statementsApi'

function crop(id: string, name: string, categoryId: string): Crop {
  return { id, name, categoryId, containerIds: [], archived: false }
}

const crops = new Map(
  [
    crop('carrot', 'Gulerod', 'roots'),
    crop('sprouts', 'Rosenkål', 'cabbages'),
    crop('kale', 'Grønkål', 'cabbages'),
  ].map((each) => [each.id, each]),
)
const categories = [
  { id: 'cabbages', name: 'Kål' },
  { id: 'roots', name: 'Rodfrugter' },
]

function line(
  cropId: string,
  priceStatus: StatementLine['priceStatus'],
  pricePerKg?: number,
): StatementLine {
  return { cropId, priceStatus, pricePerKg, weighings: 1, netGrams: 1_000, amount: pricePerKg ?? 0 }
}

describe('statement rows (US-MO-01)', () => {
  it('AC3: sorts by category and name, and a crop from the lowest price to free and missing', () => {
    const rows = statementRows(
      [
        line('carrot', 'PRICED', 30),
        line('sprouts', 'MISSING'),
        line('sprouts', 'PRICED', 200),
        line('kale', 'PRICED', 120),
        line('sprouts', 'FREE'),
        line('sprouts', 'PRICED', 160),
      ],
      crops,
      categories,
    )

    expect(
      rows.map(({ crop, line }) => `${crop?.name} ${line.priceStatus} ${line.pricePerKg ?? ''}`),
    ).toEqual([
      'Grønkål PRICED 120',
      'Rosenkål PRICED 160',
      'Rosenkål PRICED 200',
      'Rosenkål FREE ',
      'Rosenkål MISSING ',
      'Gulerod PRICED 30',
    ])
  })

  it('gives every line its own key', () => {
    const rows = statementRows(
      [line('kale', 'PRICED', 120), line('kale', 'PRICED', 130)],
      crops,
      categories,
    )

    expect(new Set(rows.map((row) => row.key)).size).toBe(2)
  })
})
