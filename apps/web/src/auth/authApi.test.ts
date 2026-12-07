import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createAuthApi } from './authApi'

function authApiAnswering(response: Response | Error) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return { api: createAuthApi(createApiClient<paths>({ fetch })), fetch }
}

const user = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test User',
  email: 'test@example.com',
  roles: ['GARDENER'],
}

describe('authApi', () => {
  it('posts e-mail and password and returns the user on success', async () => {
    const { api, fetch } = authApiAnswering(Response.json(user))

    const result = await api.logIn('test@example.com', 'secret')

    expect(result).toEqual({ ok: true, user })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/api/v1/auth/login')
    expect(await request.json()).toEqual({ email: 'test@example.com', password: 'secret' })
  })

  it('maps 401 to wrong credentials', async () => {
    const { api } = authApiAnswering(
      Response.json({ detail: 'Wrong e-mail or password' }, { status: 401 }),
    )

    expect(await api.logIn('test@example.com', 'wrong')).toEqual({
      ok: false,
      reason: 'wrong-credentials',
    })
  })

  it('maps 429 to blocked', async () => {
    const { api } = authApiAnswering(Response.json({}, { status: 429 }))

    expect(await api.logIn('test@example.com', 'secret')).toEqual({ ok: false, reason: 'blocked' })
  })

  it('maps a network error to unavailable', async () => {
    const { api } = authApiAnswering(new TypeError('Failed to fetch'))

    expect(await api.logIn('test@example.com', 'secret')).toEqual({
      ok: false,
      reason: 'unavailable',
    })
  })

  it('returns no user when there is no session', async () => {
    const { api } = authApiAnswering(new Response(null, { status: 401 }))

    expect(await api.currentUser()).toBeNull()
  })

  it('rejects when the server does not confirm the logout', async () => {
    const { api } = authApiAnswering(new Response(null, { status: 403 }))

    await expect(api.logOut()).rejects.toThrow()
  })
})
