import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createHarvestPlansApi } from './harvestPlansApi'

function harvestPlansApiAnswering(response: Response) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => response)
  return createHarvestPlansApi(createApiClient<paths>({ fetch }))
}

function problem(status: number, detail: string) {
  return Response.json(
    { status, detail },
    { status, headers: { 'Content-Type': 'application/problem+json' } },
  )
}

describe('removing a crop from the harvest plan', () => {
  it('US-BE-01: tells a crop with orders apart from a closed week', async () => {
    const api = harvestPlansApiAnswering(
      problem(409, 'The crop has orders. Set it to FINISHED instead'),
    )

    expect(await api.removeItem('plan', 'item')).toEqual({ ok: false, reason: 'has-orders' })
  })

  it('US-HL-02 AC8: a closed week is still a conflict', async () => {
    const api = harvestPlansApiAnswering(
      problem(409, 'The week is closed and its harvest plan cannot be created or changed'),
    )

    expect(await api.removeItem('plan', 'item')).toEqual({ ok: false, reason: 'conflict' })
  })

  it('answers null when the crop is removed', async () => {
    const api = harvestPlansApiAnswering(new Response(null, { status: 204 }))

    expect(await api.removeItem('plan', 'item')).toEqual({ ok: true, value: null })
  })
})

describe('adding crops to the harvest plan', () => {
  const kale = { cropId: 'kale', status: 'NEW' as const }

  it('US-HL-07 AC4: says which crops could not be added', async () => {
    const crops = [{ cropId: 'kale', reason: 'ON_PLAN' }]
    const api = harvestPlansApiAnswering(
      Response.json({ status: 409, detail: 'No crops were added', crops }, { status: 409 }),
    )

    expect(await api.addItems('plan', [kale])).toEqual({
      ok: false,
      reason: 'conflict',
      rejected: crops,
    })
  })

  it('US-HL-07 AC4: a closed week is a conflict without crops', async () => {
    const api = harvestPlansApiAnswering(problem(409, 'The week is closed'))

    expect(await api.addItems('plan', [kale])).toEqual({
      ok: false,
      reason: 'conflict',
      rejected: [],
    })
  })
})
