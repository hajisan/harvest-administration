import { IDBFactory } from 'fake-indexeddb'
import { describe, expect, it, vi } from 'vitest'
import type { CurrentUser } from '../auth/authApi'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createTodaysHarvestApi, type LineWeighingInput } from '../todaysharvest/todaysHarvestApi'
import {
  createWeighingsApi,
  type Weighing,
  type WeighingCorrection,
  type WeighingInput,
} from '../weighing/weighingsApi'
import { createDeviceStore, type DeviceStore } from './deviceStore'
import type { NewQueuedWeighing } from './weighingQueue'
import { createWeighingQueue, MAX_SERVER_ERRORS } from './weighingQueue'

const anna: CurrentUser = {
  id: 'gardener-1',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}
const other: CurrentUser = { ...anna, id: 'gardener-2', name: 'Other Gardener' }

function weighing(grossGrams: number, extra: Partial<NewQueuedWeighing> = {}): NewQueuedWeighing {
  return {
    owner: { id: anna.id, name: anna.name },
    weighedOn: '2026-12-13',
    cropId: 'spinach',
    customerId: 'restaurant-a',
    grossGrams,
    tareGramsEach: 0,
    ...extra,
  }
}

type Trouble = 'no-connection' | 'lost-answer' | number

/**
 * A server that saves each key once, as the API does. `trouble` is what goes wrong with the next
 * requests: no connection, an answer that is lost after the weighing is saved, or a status.
 */
function server() {
  const saved = new Map<string, Weighing>()
  const deleted = new Set<string>()
  const trouble: Trouble[] = []
  let session: CurrentUser | null = anna
  let reachable = true

  function failure(status: number) {
    const reasons: Record<number, string> = {
      400: 'invalid',
      401: 'session-ended',
      403: 'forbidden',
      404: 'not-found',
      409: 'archived',
      412: 'session-ended',
    }
    return { ok: false as const, reason: (reasons[status] ?? 'unavailable') as never, status }
  }

  function save(input: Omit<WeighingInput, 'cropId' | 'customerId'> & Partial<WeighingInput>) {
    const next = trouble.shift()
    if (!reachable || next === 'no-connection') {
      return { ok: false as const, reason: 'unavailable' as const }
    }
    if (typeof next === 'number') return failure(next)
    const earlier = saved.get(input.idempotencyKey)
    const value: Weighing = earlier ?? {
      id: `saved-${saved.size + 1}`,
      cropId: input.cropId ?? 'spinach',
      customerId: input.customerId ?? 'restaurant-a',
      weighedOn: input.weighedOn ?? '2026-12-13',
      containerId: input.containerId,
      containerCount: input.containerCount ?? 0,
      tareGramsEach: 0,
      grossGrams: input.grossGrams,
      netGrams: input.grossGrams,
      priceStatus: 'MISSING',
      amount: 0,
      createdAt: '2026-12-13T10:00:00Z',
      registeredAt: input.registeredAt ?? '2026-12-13T10:00:00Z',
      cropAndCustomerFixed: false,
    }
    saved.set(input.idempotencyKey, value)
    if (next === 'lost-answer') return { ok: false as const, reason: 'unavailable' as const }
    return { ok: true as const, value }
  }

  /** The API's check: what is sent for another user than the one logged in is refused. */
  const wrongUser = (registeredBy?: string) =>
    registeredBy !== undefined && registeredBy !== session?.id

  const register = vi.fn(async (input: WeighingInput, registeredBy?: string) =>
    wrongUser(registeredBy) ? failure(412) : save(input),
  )
  const weighLine = vi.fn(
    async (lineId: string, input: LineWeighingInput, registeredBy?: string) => {
      if (wrongUser(registeredBy)) return failure(412)
      const result = save(input)
      if (!result.ok) return result
      return { ok: true as const, value: { weighing: result.value, line: { id: lineId } as never } }
    },
  )
  const correct = vi.fn(async (id: string, values: WeighingCorrection, registeredBy?: string) => {
    if (wrongUser(registeredBy)) return failure(412)
    const next = trouble.shift()
    if (typeof next === 'number') return failure(next)
    if (next) return { ok: false as const, reason: 'unavailable' as const }
    const entry = [...saved].find(([, each]) => each.id === id)
    if (!entry) return failure(404)
    const value = { ...entry[1], ...values, containerCount: values.containerCount ?? 0 }
    saved.set(entry[0], value)
    return { ok: true as const, value }
  })
  const remove = vi.fn(async (id: string, registeredBy?: string) => {
    if (wrongUser(registeredBy)) return failure(412)
    deleted.add(id)
    return { ok: true as const, value: null }
  })
  const currentUser = vi.fn(async () => (reachable ? session : ('unreachable' as const)))
  return {
    apis: { currentUser, register, weighLine, correct, remove },
    trouble,
    logIn: (user: CurrentUser | null) => (session = user),
    connect: (on: boolean) => (reachable = on),
    weights: () =>
      [...saved.values()].filter((each) => !deleted.has(each.id)).map((each) => each.grossGrams),
    saved,
  }
}

/** A tab of the app: its queue, with retries that wait until the test lets the time pass. */
function tab(
  at: ReturnType<typeof server>,
  factory = new IDBFactory(),
  online = true,
  clock = { ms: Date.parse('2026-12-13T09:00:00Z') },
) {
  const waits: number[] = []
  let retry: (() => void) | null = null
  const queue = createWeighingQueue({
    store: countedStore(factory),
    apis: at.apis,
    now: () => clock.ms,
    online: () => online,
    schedule: (run, ms) => {
      waits.push(ms)
      retry = run
      return () => (retry = null)
    },
  })
  return {
    queue,
    factory,
    waits,
    retries: () => retry !== null,
    /** The pause is over. Without one, as when the gardener asks for it. */
    async retry() {
      if (retry) retry()
      else void queue.sendNow()
      await quiet()
    },
    /** Every entry on the device as weight and state. */
    entries: () =>
      queue.state().entries.map((each) => [each.grossGrams, each.rejection ?? 'waiting']),
  }
}

/** The store's operations that are not done, across every tab in the test. */
let storing = 0

function countedStore(factory: IDBFactory): DeviceStore {
  const counted = Object.entries(createDeviceStore(factory)).map(([name, operation]) => [
    name,
    async (...args: unknown[]) => {
      storing++
      try {
        return await (operation as (...args: unknown[]) => unknown)(...args)
      } finally {
        storing--
      }
    },
  ])
  return Object.fromEntries(counted) as DeviceStore
}

/**
 * Waits until the queue has nothing more to do, without asking it to send. It uses the store before
 * and after every request, and the requests answer at once, so a store at rest means it is done.
 */
async function quiet() {
  do await new Promise((resolve) => setTimeout(resolve))
  while (storing > 0)
}

async function loggedIn(at: ReturnType<typeof server>, factory?: IDBFactory) {
  const opened = tab(at, factory)
  opened.queue.setUser(anna.id)
  await opened.queue.sendNow()
  return opened
}

describe('the queue sends what the device kept (US-OF-02)', () => {
  it('AC1 and AC2: weighings without a connection wait on the device and are sent once each, oldest first', async () => {
    const at = server()
    at.connect(false)
    const first = await loggedIn(at)
    await first.queue.add(weighing(100))
    await first.queue.add(weighing(200))
    await first.queue.add(weighing(300))
    await first.queue.sendNow()
    expect(at.apis.register).not.toHaveBeenCalled()
    expect(first.queue.state().connected).toBe(false)

    // The app is closed and opened again, and then the connection returns.
    const reopened = await loggedIn(at, first.factory)
    expect(reopened.entries()).toEqual([
      [100, 'waiting'],
      [200, 'waiting'],
      [300, 'waiting'],
    ])
    at.connect(true)
    await reopened.retry()

    expect(at.weights()).toEqual([100, 200, 300])
    expect(at.apis.register).toHaveBeenCalledTimes(3)
    expect(reopened.entries()).toEqual([])
    expect(reopened.queue.state().connected).toBe(true)
  })

  it('AC2: after a lost answer the same key is sent again, and the weighing is saved once', async () => {
    const at = server()
    const { queue, retry } = await loggedIn(at)
    at.trouble.push('lost-answer')
    await queue.add(weighing(500))
    await quiet()
    expect(queue.state().entries).toHaveLength(1)

    await retry()

    const keys = at.apis.register.mock.calls.map(([input]) => input.idempotencyKey)
    expect(keys).toHaveLength(2)
    expect(new Set(keys).size).toBe(1)
    expect(at.weights()).toEqual([500])
    expect(queue.state().entries).toEqual([])
  })

  it('AC11: each is sent with its day and the time it was made on the device', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    await queue.add(weighing(500))
    await queue.add(weighing(600, { orderLineId: 'line-1' }))
    await queue.sendNow()

    expect(at.apis.register).toHaveBeenCalledWith(
      expect.objectContaining({
        weighedOn: '2026-12-13',
        registeredAt: '2026-12-13T09:00:00.000Z',
      }),
      anna.id,
    )
    expect(at.apis.weighLine).toHaveBeenCalledWith(
      'line-1',
      expect.objectContaining({ registeredAt: '2026-12-13T09:00:00.000Z', grossGrams: 600 }),
      anna.id,
    )
  })

  it('tells what the server saved', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    const settled = vi.fn()
    queue.onSettled(settled)

    await queue.add(weighing(500, { orderLineId: 'line-1' }))
    await queue.sendNow()

    expect(settled).toHaveBeenCalledWith(
      expect.objectContaining({
        weighing: expect.objectContaining({ id: 'saved-1', grossGrams: 500 }),
        line: { id: 'line-1' },
      }),
    )
  })

  it('a weighing goes from waiting to saved in one step, so it is never gone from the list', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    const listed = new Set<string>()
    const seen: number[] = []
    queue.onSettled((settled) => settled.weighing && listed.add(settled.weighing.id))
    // Looks after each step is complete, as the page draws.
    queue.subscribe(() =>
      queueMicrotask(() => seen.push(queue.state().entries.length + listed.size)),
    )

    await queue.add(weighing(500))
    await quiet()

    expect(listed.size).toBe(1)
    expect(new Set(seen)).toEqual(new Set([1]))
  })

  it('without a connection it tries again with longer and longer pauses, at most a minute', async () => {
    const at = server()
    at.connect(false)
    const { queue, retry, waits } = await loggedIn(at)
    await queue.add(weighing(500))
    await queue.sendNow()
    waits.length = 0
    for (let i = 0; i < 6; i++) await retry()

    expect(waits).toEqual([...waits].sort((a, b) => a - b))
    expect(waits.at(-1)).toBe(60_000)
  })

  it('with nothing waiting and a connection it asks the server nothing', async () => {
    const at = server()
    const { queue, retries } = await loggedIn(at)
    await queue.sendNow()

    expect(at.apis.currentUser).not.toHaveBeenCalled()
    expect(retries()).toBe(false)
  })

  it('a device that cannot store says so, and nothing is queued', async () => {
    const at = server()
    const queue = createWeighingQueue({ store: createDeviceStore(undefined), apis: at.apis })
    queue.setUser(anna.id)

    await expect(queue.add(weighing(500))).rejects.toThrow()
    expect(queue.state().entries).toEqual([])
  })
})

describe('a weighing the server rejects (US-OF-02 AC3)', () => {
  it.each([
    [400, 'invalid'],
    [404, 'not-found'],
    [409, 'archived'],
    [422, 'too-old'],
  ])('%i puts it under «Skal rettes» as %s, and the rest are sent', async (status, rejection) => {
    const at = server()
    at.trouble.push(status)
    const { queue, entries } = await loggedIn(at)
    at.connect(false)
    await queue.add(weighing(100))
    await queue.add(weighing(200))
    at.connect(true)
    await queue.sendNow()

    expect(entries()).toEqual([[100, rejection]])
    expect(at.weights()).toEqual([200])
  })

  it('a changed line is its own reason', async () => {
    const at = server()
    at.apis.weighLine.mockResolvedValueOnce({
      ok: false,
      reason: 'line-changed' as never,
      status: 409,
    })
    const { queue, entries } = await loggedIn(at)
    await queue.add(weighing(100, { orderLineId: 'line-1' }))
    await queue.sendNow()

    expect(entries()).toEqual([[100, 'line-changed']])
  })

  it('corrected, it is sent again with the same key', async () => {
    const at = server()
    at.trouble.push(400)
    const { queue } = await loggedIn(at)
    await queue.add(weighing(100))
    await queue.sendNow()
    const [entry] = queue.state().entries

    await queue.change(entry.key, { ...entry, grossGrams: 150 })
    await queue.sendNow()

    expect(at.weights()).toEqual([150])
    expect(at.apis.register.mock.calls[1][0].idempotencyKey).toBe(entry.key)
    expect(at.apis.correct).not.toHaveBeenCalled()
  })

  it('on a cancelled line it can be saved without an order, with the same key and day', async () => {
    const at = server()
    at.trouble.push(404)
    const { queue } = await loggedIn(at)
    await queue.add(weighing(100, { orderLineId: 'line-1', weighedOn: '2026-12-12' }))
    await queue.sendNow()
    const [entry] = queue.state().entries

    await queue.weighWithoutOrder(entry.key)
    await queue.sendNow()

    expect(at.apis.register).toHaveBeenCalledWith(
      expect.objectContaining({
        idempotencyKey: entry.key,
        weighedOn: '2026-12-12',
        cropId: 'spinach',
        customerId: 'restaurant-a',
      }),
      anna.id,
    )
    expect(at.weights()).toEqual([100])
  })

  it('500: the rest are sent, and after five attempts it is shown, and can still be sent', async () => {
    const at = server()
    const { queue, retry, entries } = await loggedIn(at)
    at.trouble.push(500)
    await queue.add(weighing(100))
    await quiet()
    // The second attempt fails too, while the newer weighing is saved.
    at.trouble.push(500)
    await queue.add(weighing(200))
    await quiet()
    expect(at.weights()).toEqual([200])
    expect(queue.state().connected).toBe(true)

    const attempts = () => at.apis.register.mock.calls.filter(([i]) => i.grossGrams === 100).length
    expect(attempts()).toBe(2)
    at.trouble.push(500)
    await retry()
    at.trouble.push(500)
    await retry()
    expect(attempts()).toBe(4)
    expect(entries()).toEqual([[100, 'waiting']])
    at.trouble.push(500)
    await retry()
    expect(attempts()).toBe(5)
    expect(entries()).toEqual([[100, 'server-error']])

    // It is not sent by itself any more, but it can be.
    await retry()
    expect(attempts()).toBe(5)
    await queue.sendAgain(queue.state().entries[0].key)
    await queue.sendNow()
    expect(at.weights().sort()).toEqual([100, 200])
  })

  it.each([502, 503, 504])('%i is no connection: the queue stops and waits', async (status) => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.connect(false)
    await queue.add(weighing(100))
    await queue.add(weighing(200))
    at.connect(true)
    at.trouble.push(status)
    await queue.sendNow()

    expect(at.apis.register).toHaveBeenCalledTimes(1)
    expect(entries()).toEqual([
      [100, 'waiting'],
      [200, 'waiting'],
    ])
    expect(queue.state().connected).toBe(false)
  })
})

describe('whose weighings are sent (US-OF-02 AC4)', () => {
  it('an ended session stops the queue, and after the next login they are sent', async () => {
    const at = server()
    const { queue, retries } = await loggedIn(at)
    at.logIn(null)
    await queue.add(weighing(100))
    await queue.sendNow()
    expect(queue.state().halted).toBe('session-ended')
    expect(at.apis.register).not.toHaveBeenCalled()
    expect(retries()).toBe(false)

    queue.setUser(null)
    at.logIn(anna)
    queue.setUser(anna.id)
    await queue.sendNow()

    expect(queue.state().halted).toBeNull()
    expect(at.weights()).toEqual([100])
  })

  it('a session that ends between two weighings keeps the second', async () => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.connect(false)
    await queue.add(weighing(100))
    await queue.add(weighing(200))
    at.connect(true)
    at.apis.register.mockImplementationOnce(async (input) => {
      at.trouble.push(401)
      at.logIn(null)
      return { ok: true, value: { ...input, id: 'x' } as never }
    })
    await queue.sendNow()

    expect(entries()).toEqual([[200, 'waiting']])
    expect(queue.state().halted).toBe('session-ended')
  })

  it('another user on the same device never sends them, and they wait for their owner', async () => {
    const at = server()
    at.connect(false)
    const first = await loggedIn(at)
    await first.queue.add(weighing(100))
    first.queue.setUser(null)

    at.connect(true)
    at.logIn(other)
    first.queue.setUser(other.id)
    await first.queue.sendNow()
    expect(at.apis.register).not.toHaveBeenCalled()
    expect(first.entries()).toEqual([[100, 'waiting']])

    at.logIn(anna)
    first.queue.setUser(anna.id)
    await first.queue.sendNow()
    expect(at.weights()).toEqual([100])
  })

  it('a session that belongs to someone else, e.g. from another tab, sends nothing', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    at.logIn(other)
    await queue.add(weighing(100))
    await queue.sendNow()

    expect(at.apis.register).not.toHaveBeenCalled()
    expect(queue.state().halted).toBe('session-ended')
  })

  it('US-AU-05: 401 with an old session id, but still logged in: sends once more and never says logged out', async () => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    const halted: unknown[] = []
    queue.subscribe(() => halted.push(queue.state().halted))
    at.trouble.push(401)
    await queue.add(weighing(100))
    await queue.sendNow()

    expect(at.apis.register).toHaveBeenCalledTimes(2)
    expect(at.weights()).toEqual([100])
    expect(entries()).toEqual([])
    expect(halted).not.toContain('session-ended')
  })

  it('US-AU-05: 401 again after the one extra attempt stops the queue, and it does not go round', async () => {
    const at = server()
    const { queue, entries, retries } = await loggedIn(at)
    at.trouble.push(401, 401, 401, 401)
    await queue.add(weighing(100))
    await quiet()

    expect(at.apis.register).toHaveBeenCalledTimes(2)
    expect(queue.state().halted).toBe('session-ended')
    expect(retries()).toBe(false)
    expect(entries()).toEqual([[100, 'waiting']])
  })

  it('US-AU-05: 401 and then no answer about who is logged in is no connection, and it waits', async () => {
    const at = server()
    const { queue, entries, retry } = await loggedIn(at)
    const halted: unknown[] = []
    queue.subscribe(() => halted.push(queue.state().halted))
    at.trouble.push(401)
    at.apis.currentUser.mockResolvedValueOnce(anna).mockResolvedValueOnce('unreachable')
    await queue.add(weighing(100))
    await quiet()

    expect(at.apis.register).toHaveBeenCalledOnce()
    expect(queue.state().connected).toBe(false)
    expect(entries()).toEqual([[100, 'waiting']])

    await retry()
    expect(at.weights()).toEqual([100])
    expect(halted).not.toContain('session-ended')
  })

  describe.each(['corrected', 'deleted'] as const)(
    'US-AU-05: 401 on a weighing %s on the device after the server got it',
    (how) => {
      const refused = { ok: false as const, reason: 'session-ended' as never, status: 401 }

      /** The server has the weighing, but its answer was lost. Then it is corrected or deleted. */
      async function changeRefused(at: ReturnType<typeof server>, times: number) {
        const opened = await loggedIn(at)
        const halted: unknown[] = []
        at.trouble.push('lost-answer')
        await opened.queue.add(weighing(100))
        await quiet()
        opened.queue.subscribe(() => halted.push(opened.queue.state().halted))
        const request = how === 'corrected' ? at.apis.correct : at.apis.remove
        for (let i = 0; i < times; i++) request.mockResolvedValueOnce(refused)
        const [entry] = opened.queue.state().entries
        const change = () =>
          how === 'corrected'
            ? opened.queue.change(entry.key, { ...entry, grossGrams: 150 })
            : opened.queue.remove(entry.key)
        return { ...opened, halted, request, change }
      }
      const changed = how === 'corrected' ? [150] : []

      it('still logged in: sends once more and never says logged out', async () => {
        const at = server()
        const { queue, halted, request, change } = await changeRefused(at, 1)
        await change()
        await quiet()

        expect(request).toHaveBeenCalledTimes(2)
        expect(at.weights()).toEqual(changed)
        expect(queue.state().entries).toEqual([])
        expect(halted).not.toContain('session-ended')
      })

      it('401 again stops the queue with the change on the device', async () => {
        const at = server()
        const { queue, retries, request, change } = await changeRefused(at, 4)
        await change()
        await quiet()

        expect(request).toHaveBeenCalledTimes(2)
        expect(queue.state().halted).toBe('session-ended')
        expect(retries()).toBe(false)
        expect(queue.state().entries).toHaveLength(1)
        expect(at.weights()).toEqual([100])
      })

      it('no answer about who is logged in is no connection, and the change waits', async () => {
        const at = server()
        const { queue, halted, retry, change } = await changeRefused(at, 1)
        at.apis.currentUser.mockResolvedValueOnce(anna).mockResolvedValueOnce('unreachable')
        await change()
        await quiet()

        expect(queue.state().connected).toBe(false)
        expect(queue.state().entries).toHaveLength(1)
        await retry()
        expect(at.weights()).toEqual(changed)
        expect(halted).not.toContain('session-ended')
      })
    },
  )

  it('403 with an expired CSRF token: asks who is logged in, gets a new token and sends once more', async () => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.trouble.push(403)
    await queue.add(weighing(100))
    await queue.sendNow()

    // Once before the round, and once for the new token.
    expect(at.apis.currentUser).toHaveBeenCalledTimes(2)
    expect(at.apis.register).toHaveBeenCalledTimes(2)
    expect(at.weights()).toEqual([100])
    expect(entries()).toEqual([])
  })

  it.each([
    [{ ...anna, roles: ['KITCHEN' as const] }, 'no-role'],
    [{ ...anna, mustChangePassword: true }, 'temporary-password'],
    [anna, 'forbidden'],
  ])('403 again stops the queue and says why: %#', async (user, halted) => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.logIn(user)
    at.trouble.push(403, 403)
    at.connect(false)
    await queue.add(weighing(100))
    await queue.add(weighing(200))
    at.connect(true)
    await queue.sendNow()

    expect(at.apis.register).toHaveBeenCalledTimes(2)
    expect(queue.state().halted).toBe(halted)
    expect(entries()).toEqual([
      [100, 'waiting'],
      [200, 'waiting'],
    ])
  })
})

describe('a waiting weighing is corrected or deleted (US-OF-02)', () => {
  async function waiting() {
    const at = server()
    at.connect(false)
    const opened = await loggedIn(at)
    await opened.queue.add(weighing(100))
    await opened.queue.sendNow()
    return { at, ...opened, key: opened.queue.state().entries[0].key }
  }

  it('never sent: it is only changed on the device, and saved once with the new weight', async () => {
    const { at, queue, key } = await waiting()
    await queue.change(key, { ...weighing(150) })
    at.connect(true)
    await queue.sendNow()

    expect(at.weights()).toEqual([150])
    expect(at.apis.correct).not.toHaveBeenCalled()
  })

  it('never sent: deleted, the server never hears of it, and it can be undone', async () => {
    const { at, queue, key } = await waiting()
    const undo = await queue.remove(key)
    expect(queue.state().entries).toEqual([])

    await undo?.()
    at.connect(true)
    await queue.sendNow()
    expect(at.weights()).toEqual([100])
  })

  it('sent with a lost answer: the change reaches the weighing the server already has', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    at.trouble.push('lost-answer')
    await queue.add(weighing(100))
    await quiet()
    const [entry] = queue.state().entries

    await queue.change(entry.key, { ...entry, grossGrams: 150 })
    await queue.sendNow()

    expect(at.weights()).toEqual([150])
    expect(at.apis.correct).toHaveBeenCalledTimes(1)
  })

  it('sent with a lost answer: deleted, it does not stay on the server', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    at.trouble.push('lost-answer')
    await queue.add(weighing(100))
    await quiet()

    const undo = await queue.remove(queue.state().entries[0].key)
    await queue.sendNow()

    expect(undo).toBeNull()
    expect(at.weights()).toEqual([])
    expect(queue.state().entries).toEqual([])
  })

  it('changed while it is being sent, the change is not lost', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    const real = at.apis.register.getMockImplementation()!
    at.apis.register.mockImplementationOnce(async (input) => {
      await queue.change(input.idempotencyKey, { ...weighing(150) })
      return real(input)
    })
    await queue.add(weighing(100))
    await queue.sendNow()

    expect(at.weights()).toEqual([150])
    expect(queue.state().entries).toEqual([])
  })

  it('a change made while the server rejects the old figures is sent, not marked as rejected', async () => {
    const at = server()
    const { queue } = await loggedIn(at)
    at.apis.register.mockImplementationOnce(async (input) => {
      await queue.change(input.idempotencyKey, { ...weighing(150) })
      return { ok: false, reason: 'invalid' as never, status: 400 }
    })
    await queue.add(weighing(100))
    await queue.sendNow()

    expect(at.weights()).toEqual([150])
  })

  it('without a change on the device, what someone else corrected on the server stays', async () => {
    const at = server()
    const { queue, retry } = await loggedIn(at)
    at.trouble.push('lost-answer')
    await queue.add(weighing(100))
    await quiet()
    const [key, saved] = [...at.saved][0]
    at.saved.set(key, { ...saved, grossGrams: 120 })

    await retry()

    expect(at.weights()).toEqual([120])
    expect(at.apis.correct).not.toHaveBeenCalled()
  })

  it('a change the server refuses is shown, and can be taken off the device', async () => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.trouble.push('lost-answer')
    await queue.add(weighing(100))
    await quiet()
    const [entry] = queue.state().entries
    await queue.change(entry.key, { ...entry, grossGrams: 150 })
    await queue.sendNow()
    expect(at.weights()).toEqual([150])

    at.trouble.push('lost-answer')
    await queue.add(weighing(200))
    await quiet()
    const [second] = queue.state().entries
    at.apis.correct.mockResolvedValueOnce({ ok: false, reason: 'forbidden' as never, status: 403 })
    await queue.change(second.key, { ...second, grossGrams: 250 })
    await queue.sendNow()
    expect(entries()).toEqual([[250, 'change-refused']])

    await queue.discard(second.key)
    expect(queue.state().entries).toEqual([])
    expect(at.weights()).toEqual([150, 200])
  })
})

describe('the server knows who made what the queue sends (US-OF-02)', () => {
  /** The app's own API clients over a server that writes down every request. */
  function wire(answer: (method: string, path: string) => { status: number; body?: unknown }) {
    const sent: { method: string; path: string; registeredBy: string | null }[] = []
    const client = createApiClient<paths>({
      fetch: async (request) => {
        const path = new URL(request.url).pathname
        const registeredBy = request.headers.get('X-Registered-By')
        if (request.method !== 'GET') sent.push({ method: request.method, path, registeredBy })
        const { status, body } = answer(request.method, path)
        return new Response(body === undefined ? null : JSON.stringify(body), {
          status,
          headers: { 'Content-Type': 'application/json' },
        })
      },
    })
    const weighings = createWeighingsApi(client)
    const { register, correct, remove } = weighings
    const { weighLine } = createTodaysHarvestApi(client)
    return { sent, apis: { register, correct, remove, weighLine } }
  }

  it('every request it can make says who made the weighing', async () => {
    let answers = false
    const { sent, apis } = wire((method, path) => {
      if (!answers) return { status: 503 }
      if (method === 'DELETE') return { status: 204 }
      const weighing = { id: 'saved-1', cropId: 'spinach', customerId: 'restaurant-a' }
      return path.includes('/lines/')
        ? { status: 201, body: { weighing, line: { id: 'line-1' } } }
        : { status: 201, body: weighing }
    })
    const at = server()
    const { queue } = tab({ ...at, apis: { ...at.apis, ...apis } as never })
    queue.setUser(anna.id)
    // Sent without an answer, so the server must be told that one is changed and the other deleted.
    async function afterALostAnswer(entry: NewQueuedWeighing, change: () => Promise<unknown>) {
      answers = false
      await queue.add(entry)
      await quiet()
      at.logIn(null)
      await change()
      await quiet()
      at.logIn(anna)
      answers = true
      await queue.sendNow()
      await quiet()
    }
    const first = () => queue.state().entries[0]
    await afterALostAnswer(weighing(100, { orderLineId: 'line-1' }), () =>
      queue.change(first().key, { ...first(), grossGrams: 150 }),
    )
    await afterALostAnswer(weighing(200), () => queue.remove(first().key))

    expect(new Set(sent.map(({ method, path }) => `${method} ${path}`))).toEqual(
      new Set([
        'POST /api/v1/todays-harvest/lines/line-1/weighings',
        'POST /api/v1/weighings',
        'PUT /api/v1/weighings/saved-1',
        'DELETE /api/v1/weighings/saved-1',
      ]),
    )
    expect(new Set(sent.map((each) => each.registeredBy))).toEqual(new Set([anna.id]))
  })

  it('a user switch in the middle of sending stops the queue, and the rest is sent once by the right user', async () => {
    const at = server()
    at.connect(false)
    const { queue, entries } = await loggedIn(at)
    for (const grams of [100, 200, 300]) await queue.add(weighing(grams))
    await quiet()
    at.connect(true)
    // Another user logs in in another tab, after the queue has asked who is logged in.
    const save = at.apis.register.getMockImplementation()!
    at.apis.register.mockImplementationOnce(async (input, by) => {
      const answer = await save(input, by)
      at.logIn(other)
      return answer
    })

    await queue.sendNow()
    await quiet()

    expect(at.weights()).toEqual([100])
    expect(queue.state().halted).toBe('session-ended')
    expect(entries()).toEqual([
      [200, 'waiting'],
      [300, 'waiting'],
    ])
    expect(queue.state().entries.map((each) => each.serverErrors)).toEqual([0, 0])

    at.logIn(anna)
    queue.setUser(null)
    queue.setUser(anna.id)
    await quiet()
    expect(at.weights()).toEqual([100, 200, 300])
    expect(entries()).toEqual([])
  })

  it('412 never counts as a server error, however many times it is answered', async () => {
    const at = server()
    const { queue, entries } = await loggedIn(at)
    at.trouble.push(...Array<number>(MAX_SERVER_ERRORS + 1).fill(412))
    await queue.add(weighing(500))
    for (let i = 0; i < MAX_SERVER_ERRORS; i++) {
      await queue.sendNow()
      await quiet()
    }

    expect(entries()).toEqual([[500, 'waiting']])
    expect(queue.state().entries[0].serverErrors).toBe(0)
    await queue.sendNow()
    await quiet()
    await queue.sendNow()
    await quiet()
    expect(at.weights()).toEqual([500])
  })
})

describe('two tabs on the same device (US-OF-02)', () => {
  it('only one of them sends', async () => {
    const at = server()
    const factory = new IDBFactory()
    const first = await loggedIn(at, factory)
    const second = await loggedIn(at, factory)
    at.connect(false)
    for (const grams of [100, 200, 300]) await first.queue.add(weighing(grams))
    await first.queue.sendNow()
    at.connect(true)

    await Promise.all([first.queue.sendNow(), second.queue.sendNow()])

    // The key would hide a second request, so the requests are counted and not only the weighings.
    expect(at.apis.register).toHaveBeenCalledTimes(3)
    expect(at.weights()).toEqual([100, 200, 300])
  })

  it('the app closed in the middle of an attempt does not hold up the next one for long', async () => {
    const at = server()
    const factory = new IDBFactory()
    const clock = { ms: Date.parse('2026-12-13T09:00:00Z') }
    const closed = tab(at, factory, true, clock)
    await closed.queue.add(weighing(500))
    // The app is closed while it asks who is logged in, and gets no time to give up its turn.
    at.apis.currentUser.mockImplementationOnce(() => new Promise(() => {}))
    closed.queue.setUser(anna.id)
    await quiet()

    const opened = tab(at, factory, true, clock)
    opened.queue.setUser(anna.id)
    await quiet()
    expect(at.weights()).toEqual([])
    clock.ms += 13_000
    await opened.retry()

    expect(at.weights()).toEqual([500])
  })

  it('a tab with slow answers keeps its turn', async () => {
    const at = server()
    const factory = new IDBFactory()
    const clock = { ms: Date.parse('2026-12-13T09:00:00Z') }
    const slow = tab(at, factory, true, clock)
    await slow.queue.add(weighing(500))
    at.apis.currentUser.mockImplementationOnce(async () => {
      clock.ms += 7_000
      return anna
    })
    at.apis.register.mockImplementationOnce(() => new Promise(() => {}))
    slow.queue.setUser(anna.id)
    await quiet()
    clock.ms += 7_000

    const second = tab(at, factory, true, clock)
    second.queue.setUser(anna.id)
    await quiet()

    expect(at.apis.register).toHaveBeenCalledTimes(1)
  })

  it('a tab learns that another has sent its weighing', async () => {
    const at = server()
    const factory = new IDBFactory()
    at.connect(false)
    const first = await loggedIn(at, factory)
    await first.queue.add(weighing(100))
    const second = await loggedIn(at, factory)
    const settled = vi.fn()
    first.queue.onSettled(settled)
    at.connect(true)
    await second.queue.sendNow()

    await first.queue.refresh()

    expect(first.queue.state().entries).toEqual([])
    expect(settled).toHaveBeenCalledWith({ key: expect.any(String) })
  })
})
