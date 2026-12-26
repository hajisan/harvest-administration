import { describe, expect, it } from 'vitest'
import type { QueuedWeighing } from '../offline/queuedWeighing'
import type { ToWeighLine } from '../todaysharvest/todaysHarvestApi'
import { newestFirst, withQueued } from './queuedWeighings'

const line = {
  id: 'l1',
  containerId: 'crate',
  containerCount: 3,
  weighed: { numerator: 0, denominator: 1 },
  state: 'NOT_WEIGHED',
  weighings: [],
} as unknown as ToWeighLine

function onDevice(values: Partial<QueuedWeighing>): QueuedWeighing {
  return {
    key: 'k1',
    owner: { id: 'u1', name: 'Test Gartner' },
    registeredAt: '2026-12-11T09:41:00Z',
    weighedOn: '2026-12-11',
    orderLineId: 'l1',
    cropId: 'c1',
    customerId: 'r1',
    containerId: 'crate',
    containerCount: 1,
    grossGrams: 2_900,
    tareGramsEach: 900,
    attempted: false,
    serverErrors: 0,
    ...values,
  }
}

describe('AC1 and AC9: a line counts the weighings on the device (US-OF-02)', () => {
  it('is unchanged when nothing on it waits', () => {
    expect(withQueued(line, [onDevice({ orderLineId: 'other' })])).toBe(line)
  })

  it('is partly weighed with one of three crates, and shows its net weight', () => {
    const shown = withQueued(line, [onDevice({})])
    expect(shown.state).toBe('PARTLY_WEIGHED')
    expect(shown.weighed).toEqual({ numerator: 1, denominator: 1 })
    expect(shown.weighings).toMatchObject([{ id: 'k1', netGrams: 2_000 }])
  })

  it('is weighed when the saved and the waiting reach the order together', () => {
    const half = { ...line, weighed: { numerator: 3, denominator: 2 } }
    expect(withQueued(half, [onDevice({ containerCount: 1 })]).state).toBe('PARTLY_WEIGHED')
    expect(withQueued(half, [onDevice({ containerCount: 2 })]).state).toBe('WEIGHED')
  })

  it('leaves another container to the server, so the line is not taken off the list too early', () => {
    const shown = withQueued(line, [onDevice({ containerId: 'tub', containerCount: 9 })])
    expect(shown.state).toBe('PARTLY_WEIGHED')
    expect(shown.weighed.numerator).toBe(0)
  })
})

it('the newest weighing is first, also when the time zone is written differently', () => {
  const early = { registeredAt: '2026-12-11T10:00:00+01:00' }
  const late = { registeredAt: '2026-12-11T09:30:00Z' }
  expect([early, late].sort(newestFirst)).toEqual([late, early])
})
