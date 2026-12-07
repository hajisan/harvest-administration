import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from './client'

// The contract has no endpoints until US-AU-01, so the test describes one of its own.
interface TestPaths {
  '/api/v1/crops': {
    get: {
      responses: { 200: { content: { 'application/json': { name: string }[] } } }
    }
  }
}

function respondWith(body: unknown) {
  return vi.fn<(request: Request) => Promise<Response>>(async () => Response.json(body))
}

describe('createApiClient', () => {
  it('calls the path on the same origin and sends cookies', async () => {
    const fetch = respondWith([{ name: 'Rhubarb' }])
    const client = createApiClient<TestPaths>({ fetch })

    const { data } = await client.GET('/api/v1/crops')

    const request = fetch.mock.calls[0][0]
    expect(new URL(request.url).origin).toBe(window.location.origin)
    expect(new URL(request.url).pathname).toBe('/api/v1/crops')
    expect(request.credentials).toBe('include')
    expect(data).toEqual([{ name: 'Rhubarb' }])
  })
})
