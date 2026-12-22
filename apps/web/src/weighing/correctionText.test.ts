import { describe, expect, it } from 'vitest'
import type { Crop } from '../crops/cropsApi'
import { changeFailureText, correctedText, historyRows, weighingInSentence } from './correctionText'
import type { WeighingValues } from './weighingsApi'

const spinach: Crop = {
  id: 'spinach',
  name: 'Spinat',
  categoryId: 'leaves',
  containerIds: [],
  archived: false,
}
const kale: Crop = {
  id: 'kale',
  name: 'Grønkål',
  categoryId: 'leaves',
  containerIds: [],
  archived: false,
}

const names = {
  crops: new Map([
    [spinach.id, spinach],
    [kale.id, kale],
  ]),
  customers: new Map([
    ['restaurant-a', { name: 'Restaurant A' }],
    ['restaurant-b', { name: 'Restaurant B' }],
  ]),
  containers: new Map([
    ['crate', { name: 'Kasse' }],
    ['tub', { name: 'Kondibøtte' }],
  ]),
}

const registered: WeighingValues = {
  cropId: 'spinach',
  customerId: 'restaurant-a',
  containerId: 'crate',
  containerCount: 2,
  tareGramsEach: 900,
  grossGrams: 4098,
  netGrams: 2298,
  priceStatus: 'MISSING',
  amount: 0,
}

function update(before: WeighingValues, after: WeighingValues, at = '2026-12-13T09:52:00Z') {
  return { kind: 'UPDATE' as const, at, byName: 'Test Gardener', before, after }
}

describe('the history of a weighing (US-VE-02 AC3)', () => {
  it('the registration names who weighed it, the containers and the net weight', () => {
    const [row] = historyRows(
      [
        {
          kind: 'REGISTER',
          at: '2026-12-13T09:41:00Z',
          byName: 'Test Gardener',
          after: registered,
        },
      ],
      '2026-12-13',
      names,
    )
    expect(row.time).toBe('10.41')
    expect(row.text).toBe('Vejet af Test Gardener: 2 × kasse, 2.298 g')
  })

  it('US-OF-02: a weighing that waited on the device shows when it was made and when it was saved', () => {
    const register = {
      kind: 'REGISTER' as const,
      at: '2026-12-15T07:12:00Z',
      byName: 'Test Gardener',
      after: registered,
    }
    const [row] = historyRows([register], '2026-12-13', names, '2026-12-13T09:41:00Z')
    expect(row.time).toBe('08.12')
    expect(row.text).toBe(
      'Vejet af Test Gardener, 15. dec.: 2 × kasse, 2.298 g. Vejet på enheden 13. dec. kl. 10.41',
    )
  })

  it('US-OF-02: a weighing sent at once has no second time', () => {
    const register = {
      kind: 'REGISTER' as const,
      at: '2026-12-13T09:41:03Z',
      byName: 'Test Gardener',
      after: registered,
    }
    const [row] = historyRows([register], '2026-12-13', names, '2026-12-13T09:41:00Z')
    expect(row.text).toBe('Vejet af Test Gardener: 2 × kasse, 2.298 g')
  })

  it('an update shows only what changed, before and after the arrow', () => {
    const after = { ...registered, containerCount: 1, grossGrams: 2050, netGrams: 1150 }
    const [row] = historyRows([update(registered, after)], '2026-12-13', names)
    expect(row.text).toBe('Ændret af Test Gardener: 2 × kasse, 2.298 g → 1 × kasse, 1.150 g')
  })

  it('a new crop and customer are named', () => {
    const after = { ...registered, cropId: 'kale', customerId: 'restaurant-b' }
    const [row] = historyRows([update(registered, after)], '2026-12-13', names)
    expect(row.text).toBe('Ændret af Test Gardener: Spinat, Restaurant A → Grønkål, Restaurant B')
  })

  it('a new price explains the changed amount, and free is said in words', () => {
    const priced = { ...registered, priceStatus: 'PRICED' as const, pricePerKg: 40, amount: 91.92 }
    const free = { ...registered, priceStatus: 'FREE' as const }
    const rows = historyRows(
      [update(registered, priced), update(registered, free)],
      '2026-12-13',
      names,
    )
    expect(rows.map((row) => row.text)).toEqual([
      'Ændret af Test Gardener: Mangler pris → 40 kr. pr. kg',
      'Ændret af Test Gardener: Mangler pris → Gratis',
    ])
  })

  it('deletion and restore name who did it, with the date when it was another day', () => {
    const rows = historyRows(
      [
        { kind: 'DELETE', at: '2026-12-13T10:00:00Z', byName: 'Test Gardener' },
        { kind: 'RESTORE', at: '2026-12-15T08:00:00Z', byName: 'Test Admin' },
      ],
      '2026-12-13',
      names,
    )
    expect(rows.map((row) => row.text)).toEqual([
      'Slettet af Test Gardener',
      'Gendannet af Test Admin, 15. dec.',
    ])
  })
})

describe('messages about a saved weighing', () => {
  it('names the weighing as the dialog and the toast do', () => {
    expect(weighingInSentence(1250, spinach, 'Restaurant A')).toBe(
      '1.250 g spinat til Restaurant A',
    )
    expect(correctedText(kale, 'Restaurant B')).toBe(
      'Ændringen af grønkål til Restaurant B er gemt',
    )
  })

  it('says what did not happen and why', () => {
    expect(changeFailureText('correct', 'forbidden')).toBe(
      'Ændringen er ikke gemt. En gartner kan kun rette vejninger fra i dag og i går.',
    )
    expect(changeFailureText('restore', 'conflict')).toBe(
      'Vejningen er ikke gendannet. Linjen er ikke længere høstet, eller vejningen er allerede gendannet.',
    )
    expect(changeFailureText('delete', 'unavailable')).toBe(
      'Vejningen er ikke slettet. Der er ingen forbindelse. Prøv igen, når der er forbindelse.',
    )
  })
})
