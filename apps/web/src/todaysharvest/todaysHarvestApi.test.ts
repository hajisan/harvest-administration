import { expect, it } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createTodaysHarvestApi } from './todaysHarvestApi'

const answering = (detail: string) =>
  createTodaysHarvestApi(
    createApiClient<paths>({
      fetch: async () =>
        new Response(JSON.stringify({ status: 409, detail }), {
          status: 409,
          headers: { 'Content-Type': 'application/problem+json' },
        }),
    }),
  )

it('AC12: tells a line that is weighed in full from one that is closed or not harvested (US-OF-02)', async () => {
  const weighing = { idempotencyKey: 'k1', grossGrams: 500 }
  expect(await answering('The line is weighed in full').weighLine('l1', weighing)).toEqual({
    ok: false,
    reason: 'line-weighed',
    status: 409,
  })
  expect(
    await answering('Only a harvested line can be weighed').weighLine('l1', weighing),
  ).toMatchObject({ reason: 'line-changed' })
})
