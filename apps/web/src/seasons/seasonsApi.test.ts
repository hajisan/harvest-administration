import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createSeasonsApi } from './seasonsApi'

function seasonsApiAnswering(response: Response | Error) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return { api: createSeasonsApi(createApiClient<paths>({ fetch })), fetch }
}

const winter = {
  id: '00000000-0000-0000-0000-0000000000d1',
  name: 'Winter',
  fromWeek: 49,
  toWeek: 12,
  spansNewYear: true,
  year: 2026,
  startsOn: '2026-11-30',
  endsOn: '2027-03-28',
}

describe('seasonsApi (US-MD-04)', () => {
  it('AC2: asks for the dates in the shown year', async () => {
    const { api, fetch } = seasonsApiAnswering(Response.json([winter]))

    expect(await api.list(2026)).toEqual({ ok: true, value: [winter] })
    const url = new URL(fetch.mock.calls[0][0].url)
    expect(url.pathname).toBe('/api/v1/seasons')
    expect(url.search).toBe('?year=2026')
  })

  it('AC1: posts week 49 to week 12 as entered', async () => {
    const { api, fetch } = seasonsApiAnswering(Response.json(winter, { status: 201 }))
    const input = { name: 'Winter', fromWeek: 49, toWeek: 12 }

    expect(await api.create(2026, input)).toEqual({ ok: true, value: winter })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(await request.json()).toEqual(input)
  })

  it('reads a taken name as name-taken', async () => {
    const { api } = seasonsApiAnswering(new Response(null, { status: 409 }))

    expect(await api.change(2026, winter.id, winter)).toEqual({ ok: false, reason: 'name-taken' })
  })

  it('reads an empty 204 after delete as success', async () => {
    const { api, fetch } = seasonsApiAnswering(new Response(null, { status: 204 }))

    expect(await api.remove(winter.id)).toEqual({ ok: true, value: null })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('DELETE')
    expect(new URL(request.url).pathname).toBe(`/api/v1/seasons/${winter.id}`)
  })

  it('AC5: reads a rejected delete as forbidden', async () => {
    const { api } = seasonsApiAnswering(new Response(null, { status: 403 }))

    expect(await api.remove(winter.id)).toEqual({ ok: false, reason: 'forbidden' })
  })
})
