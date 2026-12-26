import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it } from 'vitest'
import { createDeviceStore } from './deviceStore'
import type { QueuedWeighing } from './queuedWeighing'

function entry(key: string, extra: Partial<QueuedWeighing> = {}): QueuedWeighing {
  return {
    key,
    owner: { id: 'gardener', name: 'Test Gardener' },
    registeredAt: '2026-12-13T09:00:00Z',
    weighedOn: '2026-12-13',
    cropId: 'spinach',
    customerId: 'restaurant-a',
    grossGrams: 500,
    tareGramsEach: 0,
    attempted: false,
    serverErrors: 0,
    ...extra,
  }
}

describe('the queue on the device (US-OF-02)', () => {
  it('keeps the weighings in the order they were made, also after the app is closed', async () => {
    const factory = new IDBFactory()
    const store = createDeviceStore(factory)
    await store.add(entry('c'))
    await store.add(entry('a'))
    await store.add(entry('b'))

    const afterRestart = createDeviceStore(factory)

    expect((await afterRestart.list()).map((each) => each.key)).toEqual(['c', 'a', 'b'])
  })

  it('a changed weighing keeps its place and its key', async () => {
    const store = createDeviceStore(new IDBFactory())
    await store.add(entry('a'))
    await store.add(entry('b'))

    await store.update('a', (each) => ({ ...each, grossGrams: 900 }))

    expect((await store.list()).map((each) => [each.key, each.grossGrams])).toEqual([
      ['a', 900],
      ['b', 500],
    ])
  })

  it('a weighing is taken off the queue by answering null', async () => {
    const store = createDeviceStore(new IDBFactory())
    await store.add(entry('a'))

    await store.update('a', () => null)

    expect(await store.list()).toEqual([])
    expect(await store.update('a', (each) => each)).toBeUndefined()
  })

  it('the same key is never stored twice', async () => {
    const store = createDeviceStore(new IDBFactory())
    await store.add(entry('a'))

    await expect(store.add(entry('a'))).rejects.toThrow()
    expect(await store.list()).toHaveLength(1)
  })

  it('only one tab at a time may send, until it is done or has been gone too long', async () => {
    const factory = new IDBFactory()
    const first = createDeviceStore(factory)
    const second = createDeviceStore(factory)

    expect(await first.takeTurn('tab-1', 1_000, 20_000)).toBe(true)
    expect(await second.takeTurn('tab-2', 2_000, 20_000)).toBe(false)
    expect(await first.takeTurn('tab-1', 10_000, 20_000)).toBe(true)
    expect(await second.takeTurn('tab-2', 29_000, 20_000)).toBe(false)
    expect(await second.takeTurn('tab-2', 30_001, 20_000)).toBe(true)

    await second.endTurn('tab-2')
    expect(await first.takeTurn('tab-1', 30_002, 20_000)).toBe(true)
  })

  it('a tab cannot end the turn of another', async () => {
    const store = createDeviceStore(new IDBFactory())
    await store.takeTurn('tab-1', 1_000, 20_000)

    await store.endTurn('tab-2')

    expect(await store.takeTurn('tab-2', 2_000, 20_000)).toBe(false)
  })

  it('without IndexedDB nothing can be stored, and it says so', async () => {
    const store = createDeviceStore(undefined)

    await expect(store.add(entry('a'))).rejects.toThrow()
    expect(await store.list()).toEqual([])
  })
})
