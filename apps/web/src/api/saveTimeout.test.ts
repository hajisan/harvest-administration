import { afterEach, describe, expect, it, vi } from 'vitest'
import { createUnweighedLinesApi } from '../unweighedlines/unweighedLinesApi'
import { createWeighingsApi } from '../weighing/weighingsApi'
import { createTodaysHarvestApi } from '../todaysharvest/todaysHarvestApi'
import { SAVE_TIMEOUT_MS } from './attempt'
import { createApiClient } from './client'

/** Never answers, but ends when the request's own signal does, as a silent server and `fetch` do. */
function silentServer() {
  const abort = new AbortController()
  const timeout = vi.spyOn(AbortSignal, 'timeout').mockReturnValue(abort.signal)
  const fetch = (request: Request) =>
    new Promise<Response>((_, reject) => {
      const end = () => reject(new Error('timed out'))
      if (request.signal.aborted) end()
      else request.signal.addEventListener('abort', end)
    })
  return { client: createApiClient({ fetch }), timeout, timeOut: () => abort.abort() }
}

const weighing = { cropId: 'kale', customerId: 'restaurant-a', grossGrams: 750 }
const line = { customerId: 'restaurant-a', description: 'Buket', quantity: 1, unitPrice: 50 }

afterEach(() => {
  vi.restoreAllMocks()
})

describe('a save in Vejning stops waiting for a silent server (#162)', () => {
  it('waits eight seconds', () => {
    expect(SAVE_TIMEOUT_MS).toBe(8_000)
  })

  const saves: [string, (client: ReturnType<typeof createApiClient>) => Promise<unknown>][] = [
    [
      'a new weighing',
      (client) => createWeighingsApi(client).register({ ...weighing, idempotencyKey: 'key' }),
    ],
    [
      'a weighing on an order line',
      (client) =>
        createTodaysHarvestApi(client).weighLine('line', {
          grossGrams: 750,
          idempotencyKey: 'key',
        }),
    ],
    ['a correction', (client) => createWeighingsApi(client).correct('id', weighing)],
    [
      'a new line without a weighing',
      (client) =>
        createUnweighedLinesApi(client).register({
          ...line,
          idempotencyKey: 'key',
          lineDate: '2026-12-13',
          source: 'VEJNING',
        }),
    ],
    ['a changed line', (client) => createUnweighedLinesApi(client).change('id', line)],
  ]

  it.each(saves)('%s answers no connection', async (_, save) => {
    const server = silentServer()

    const result = save(server.client)
    expect(server.timeout).toHaveBeenCalledWith(SAVE_TIMEOUT_MS)
    server.timeOut()

    expect(await result).toEqual({ ok: false, reason: 'unavailable' })
  })
})
