import { describe, expect, it } from 'vitest'
import type { QueuedWeighing, Rejection } from '../offline/queuedWeighing'
import {
  canWeighWithoutOrder,
  loggedOutText,
  notSentText,
  notSentTitle,
  ofOthersLine,
  ofOthersSentWhen,
  ofOthersTitle,
  rejectionText,
  syncLabel,
  syncText,
  weighedTodayText,
} from './queuedText'

function entry(values: Partial<QueuedWeighing>): QueuedWeighing {
  return {
    key: 'k1',
    owner: { id: 'u1', name: 'Test Gartner' },
    registeredAt: '2026-12-11T09:41:00Z',
    weighedOn: '2026-12-11',
    cropId: 'c1',
    customerId: 'r1',
    grossGrams: 1_000,
    tareGramsEach: 0,
    attempted: true,
    serverErrors: 0,
    ...values,
  }
}

describe('AC10: the pill says whether the device is offline and how many wait (US-OF-02)', () => {
  it.each([
    [true, 0, 'Alt sendt', 'Sendt'],
    [true, 2, '2 venter', '2 venter'],
    [false, 0, 'Offline', 'Offline'],
    [false, 2, 'Offline, 2 venter', '2 venter'],
  ])('connected %s with %i waiting', (connected, waiting, onIpad, onPhone) => {
    expect(syncText(connected, waiting, false)).toBe(onIpad)
    expect(syncText(connected, waiting, true)).toBe(onPhone)
  })

  it('says it in a whole sentence to a screen reader, also on a phone', () => {
    expect(syncLabel(false, 1)).toBe('Ingen forbindelse. 1 ændring venter og sendes automatisk.')
    expect(syncLabel(false, 0)).toBe('Ingen forbindelse. Intet venter.')
    expect(syncLabel(true, 3)).toBe('Forbundet. 3 ændringer venter på at blive sendt.')
    expect(syncLabel(true, 0)).toBe('Forbundet. Alt er sendt.')
  })
})

describe('AC3: a rejected weighing says why (US-OF-02)', () => {
  const reasons: Rejection[] = [
    'invalid',
    'not-found',
    'archived',
    'line-changed',
    'line-weighed',
    'too-old',
    'server-error',
    'change-refused',
  ]

  it('has its own text for each reason', () => {
    expect(new Set(reasons.map((rejection) => rejectionText(entry({ rejection })))).size).toBe(
      reasons.length,
    )
  })

  it('tells a cancelled order from a crop that is gone', () => {
    const rejection = 'not-found'
    expect(rejectionText(entry({ rejection, orderLineId: 'l1' }))).toMatch(/annulleret/)
    expect(rejectionText(entry({ rejection }))).toMatch(/^Afgrøden, kunden/)
  })

  it('AC12: shows what is weighed today, the time, and whether the list may be old', () => {
    const weighings = [
      { netGrams: 1_200, registeredAt: '2026-12-11T09:45:00Z' },
      { netGrams: 800, registeredAt: '2026-12-11T09:30:00Z' },
    ]
    expect(weighedTodayText(weighings, false)).toBe(
      'Vejet i dag: 1.200 g kl. 10.45, 800 g kl. 10.30.',
    )
    expect(weighedTodayText(weighings.slice(0, 1), true)).toBe(
      'Vejet i dag: 1.200 g kl. 10.45. Dagens vejninger kunne ikke hentes, så listen kan være gammel.',
    )
    expect(weighedTodayText([], true)).toBe(
      'Dagens vejninger kunne ikke hentes, så listen kan være gammel.',
    )
    expect(weighedTodayText([], false)).toBeNull()
  })

  it('offers to save it without the order only when the order is the reason', () => {
    const can = reasons.filter((rejection) =>
      canWeighWithoutOrder(entry({ rejection, orderLineId: 'l1' })),
    )
    expect(can).toEqual(['not-found', 'line-changed', 'line-weighed'])
    expect(canWeighWithoutOrder(entry({ rejection: 'not-found' }))).toBe(false)
  })
})

describe('one weighing and several (US-OF-02)', () => {
  it('AC4: on the device after the session has ended', () => {
    expect(loggedOutText(0)).toBe('Log ind igen for at fortsætte.')
    expect(loggedOutText(1)).toBe('1 vejning er gemt på enheden og sendes, når du er logget ind.')
  })

  it('at logout', () => {
    expect(`${notSentTitle(1)}. ${notSentText(1)}`).toBe(
      '1 vejning er ikke sendt. Den bliver på enheden, til du logger ind her igen.',
    )
    expect(`${notSentTitle(2)}. ${notSentText(2)}`).toBe(
      '2 vejninger er ikke sendt. De bliver på enheden, til du logger ind her igen.',
    )
  })

  it('from another user of the device', () => {
    const text = (count: number) =>
      `${ofOthersTitle('Test Gartner', count)}. ${ofOthersSentWhen('Test Gartner', count)}`
    expect(text(1)).toBe(
      '1 vejning fra Test Gartner venter på enheden. Den sendes, når Test Gartner logger ind her.',
    )
    expect(text(2)).toBe(
      '2 vejninger fra Test Gartner venter på enheden. De sendes, når Test Gartner logger ind her.',
    )
  })

  it('from another user, what each weighing is, with the date when it is not from today', () => {
    const waiting = {
      grossGrams: 1_900,
      containerCount: 1,
      tareGramsEach: 900,
      weighedOn: '2026-12-11',
      registeredAt: '2026-12-11T09:41:00Z',
    }
    expect(ofOthersLine('Spinat', 'Restaurant A', waiting, '2026-12-11')).toBe(
      'Spinat til Restaurant A, 1.000 g, kl. 10.41',
    )
    expect(ofOthersLine('Spinat', 'Restaurant A', waiting, '2026-12-13')).toBe(
      'Spinat til Restaurant A, 1.000 g, fre. 11. dec. kl. 10.41',
    )
  })
})
