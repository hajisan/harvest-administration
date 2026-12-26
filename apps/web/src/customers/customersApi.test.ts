import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createCustomersApi } from './customersApi'

function customersApiAnswering(response: Response) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => response)
  return { api: createCustomersApi(createApiClient<paths>({ fetch })), fetch }
}

function conflict(detail: string) {
  return Response.json({ status: 409, detail }, { status: 409 })
}

const input = { name: 'Restaurant A', invoiced: true, tagColour: 'FJORD' as const }

describe('customersApi (US-MD-07)', () => {
  it('AC1: sends the chosen colour', async () => {
    const { api, fetch } = customersApiAnswering(
      Response.json({ id: 'a', archived: false, ...input }, { status: 201 }),
    )

    await api.create(input)

    expect(await fetch.mock.calls[0][0].json()).toEqual(input)
  })

  it('AC3: reads a colour another active customer has as colour-taken', async () => {
    const { api } = customersApiAnswering(conflict('Another active customer has this tag colour'))

    expect(await api.change('a', input)).toEqual({ ok: false, reason: 'colour-taken' })
  })

  it('AC4: reads a ninth active customer as too-many', async () => {
    const { api } = customersApiAnswering(
      conflict('The organisation already has eight active customers. Archive one first'),
    )

    expect(await api.create(input)).toEqual({ ok: false, reason: 'too-many' })
  })

  it('AC4: reads restoring a ninth active customer as too-many', async () => {
    const { api } = customersApiAnswering(
      conflict('The organisation already has eight active customers. Archive one first'),
    )

    expect(await api.restore('a')).toEqual({ ok: false, reason: 'too-many' })
  })

  it('reads any other conflict as a taken name', async () => {
    const { api } = customersApiAnswering(conflict('A customer with this name already exists'))

    expect(await api.create(input)).toEqual({ ok: false, reason: 'name-taken' })
  })
})
