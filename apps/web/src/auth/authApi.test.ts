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
  it('US-AU-03: puts current and new password and returns the updated user', async () => {
    const updated = { ...user, mustChangePassword: false }
    const { api, fetch } = authApiAnswering(Response.json(updated))

    expect(await api.changePassword('temporary-pw', 'my-own-password')).toEqual({
      ok: true,
      user: updated,
    })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('PUT')
    expect(new URL(request.url).pathname).toBe('/api/v1/auth/password')
    expect(await request.json()).toEqual({
      currentPassword: 'temporary-pw',
      newPassword: 'my-own-password',
    })
  })

  it.each([
    [422, 'wrong-current'],
    [400, 'invalid'],
    [429, 'blocked'],
    [401, 'session-ended'],
    [500, 'no-answer'],
    [502, 'no-answer'],
  ])('US-AU-03: maps %i on a password change to %s', async (status, reason) => {
    const { api } = authApiAnswering(Response.json({}, { status }))

    expect(await api.changePassword('temporary-pw', 'my-own-password')).toEqual({
      ok: false,
      reason,
    })
  })

  it('US-AU-05: a lost answer to a password change is not the same as unchanged', async () => {
    const { api } = authApiAnswering(new TypeError('Failed to fetch'))

    expect(await api.changePassword('old-password', 'my-own-password')).toEqual({
      ok: false,
      reason: 'no-answer',
    })
  })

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

  it.each([
    ['no connection', new TypeError('Failed to fetch')],
    ['a proxy without the API behind it', new Response(null, { status: 502 })],
  ])('US-OF-02: %s is not the same as no session', async (_, answer) => {
    const { api } = authApiAnswering(answer)

    expect(await api.currentUser()).toBe('unreachable')
  })

  it('rejects when the server does not confirm the logout', async () => {
    const { api } = authApiAnswering(new Response(null, { status: 403 }))

    await expect(api.logOut()).rejects.toThrow()
  })
})
