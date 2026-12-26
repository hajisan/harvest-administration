import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createContainersApi } from './containersApi'

function containersApiAnswering(response: Response | Error) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return { api: createContainersApi(createApiClient<paths>({ fetch })), fetch }
}

const crate = {
  id: '00000000-0000-0000-0000-00000000000c',
  name: 'Crate',
  icon: 'CRATE' as const,
  tareGrams: 1800,
}
const input = { name: 'Crate', icon: 'CRATE' as const, tareGrams: 1800 }

describe('containersApi (US-MD-03)', () => {
  it('posts a new container and returns the stored one', async () => {
    const { api, fetch } = containersApiAnswering(Response.json(crate, { status: 201 }))

    expect(await api.create(input)).toEqual({ ok: true, value: crate })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/api/v1/containers')
    expect(await request.json()).toEqual(input)
  })

  it('puts a change to the container by id', async () => {
    const { api, fetch } = containersApiAnswering(Response.json(crate))

    expect(await api.change(crate.id, input)).toEqual({ ok: true, value: crate })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('PUT')
    expect(new URL(request.url).pathname).toBe(`/api/v1/containers/${crate.id}`)
  })

  it('maps 409 to a taken name', async () => {
    const { api } = containersApiAnswering(Response.json({}, { status: 409 }))

    expect(await api.create(input)).toEqual({ ok: false, reason: 'name-taken' })
  })

  it('AC2: maps 400 to invalid', async () => {
    const { api } = containersApiAnswering(Response.json({}, { status: 400 }))

    expect(await api.create({ ...input, tareGrams: 0 })).toEqual({ ok: false, reason: 'invalid' })
  })

  it('AC6: maps 403 to forbidden', async () => {
    const { api } = containersApiAnswering(new Response(null, { status: 403 }))

    expect(await api.change(crate.id, input)).toEqual({ ok: false, reason: 'forbidden' })
  })

  it('maps a network error to unavailable', async () => {
    const { api } = containersApiAnswering(new TypeError('Failed to fetch'))

    expect(await api.list()).toEqual({ ok: false, reason: 'unavailable' })
  })
})
