import { afterEach, describe, expect, it, vi } from 'vitest'
import { createApiClient } from './client'

// The tests describe paths of their own, so they do not depend on the real contract.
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
    const fetch = respondWith([{ name: 'Kale' }])
    const client = createApiClient<TestPaths>({ fetch })

    const { data } = await client.GET('/api/v1/crops')

    const request = fetch.mock.calls[0][0]
    expect(new URL(request.url).origin).toBe(window.location.origin)
    expect(new URL(request.url).pathname).toBe('/api/v1/crops')
    expect(request.credentials).toBe('include')
    expect(data).toEqual([{ name: 'Kale' }])
  })
})

interface StateChangingPaths {
  '/api/v1/things': {
    get: { responses: { 200: { content: { 'application/json': unknown } } } }
    post: { responses: { 204: { content?: never } } }
  }
}

describe('CSRF token', () => {
  afterEach(() => {
    document.cookie = 'XSRF-TOKEN=; max-age=0'
  })

  it('sends the token from the cookie in a header on state-changing requests', async () => {
    document.cookie = 'XSRF-TOKEN=token-from-cookie'
    const fetch = vi.fn<(request: Request) => Promise<Response>>(
      async () => new Response(null, { status: 204 }),
    )
    const client = createApiClient<StateChangingPaths>({ fetch })

    await client.POST('/api/v1/things')

    expect(fetch.mock.calls[0][0].headers.get('X-XSRF-TOKEN')).toBe('token-from-cookie')
  })

  it('does not send the token on reading requests', async () => {
    document.cookie = 'XSRF-TOKEN=token-from-cookie'
    const fetch = respondWith({})
    const client = createApiClient<StateChangingPaths>({ fetch })

    await client.GET('/api/v1/things')

    expect(fetch.mock.calls[0][0].headers.has('X-XSRF-TOKEN')).toBe(false)
  })
})
