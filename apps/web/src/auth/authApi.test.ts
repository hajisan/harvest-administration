import { afterEach, describe, expect, it, vi } from 'vitest'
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

  it('#183 AC1: asks who is logged in past the browser cache, so it never waits for an earlier one', async () => {
    const { api, fetch } = authApiAnswering(new Response(null, { status: 401 }))

    await api.currentUser()

    expect(fetch.mock.calls[0][0].cache).toBe('no-store')
  })

  it('rejects when the server does not confirm the logout', async () => {
    const { api } = authApiAnswering(new Response(null, { status: 403 }))

    await expect(api.logOut()).rejects.toThrow()
  })
})

/** Answers one request after the other and notes what was asked and with which CSRF token. */
function authApiAnsweringInTurn(...answers: (() => Response)[]) {
  const asked: string[] = []
  const fetch = async (request: Request) => {
    const { pathname } = new URL(request.url)
    const token = request.headers.get('X-XSRF-TOKEN')
    asked.push(`${request.method} ${pathname}${token ? ` ${token}` : ''}`)
    const answer = answers[asked.length - 1]
    if (!answer) throw new Error(`Unexpected request: ${asked.at(-1)}`)
    return answer()
  }
  return { api: createAuthApi(createApiClient<paths>({ fetch })), asked }
}

const refused = () => new Response(null, { status: 403 })
const loggedIn = () => Response.json(user)
const noConnection = () => {
  throw new TypeError('Failed to fetch')
}
const nobodyWithToken = (token: string) => () => {
  document.cookie = `XSRF-TOKEN=${token}`
  return new Response(null, { status: 401 })
}

const LOGIN = 'POST /api/v1/auth/login'
const ME = 'GET /api/v1/auth/me'

describe('a login that is answered 403 (#183)', () => {
  afterEach(() => {
    document.cookie = 'XSRF-TOKEN=; max-age=0'
  })

  it('AC1, AC2: gets a new CSRF token and logs in with it', async () => {
    const { api, asked } = authApiAnsweringInTurn(refused, nobodyWithToken('new-token'), loggedIn)

    expect(await api.logIn('test@example.com', 'secret')).toEqual({ ok: true, user })
    expect(asked).toEqual([LOGIN, ME, `${LOGIN} new-token`])
  })

  it('AC2, AC3: stops after exactly one more attempt and does not call it no connection', async () => {
    const { api, asked } = authApiAnsweringInTurn(refused, nobodyWithToken('new-token'), refused)

    expect(await api.logIn('test@example.com', 'secret')).toEqual({ ok: false, reason: 'refused' })
    expect(asked).toEqual([LOGIN, ME, `${LOGIN} new-token`])
  })

  it.each([
    [401, 'wrong-credentials'],
    [429, 'blocked'],
    [500, 'unavailable'],
  ])('AC2: reads %i on the second attempt as on the first: %s', async (status, reason) => {
    const { api } = authApiAnsweringInTurn(
      refused,
      nobodyWithToken('new-token'),
      () => new Response(null, { status }),
    )

    expect(await api.logIn('test@example.com', 'secret')).toEqual({ ok: false, reason })
  })

  it.each([
    ['before the new token', [refused, noConnection]],
    ['before the second attempt', [refused, nobodyWithToken('new-token'), noConnection]],
  ])('AC4: a connection lost %s is no connection, as today', async (_, answers) => {
    const { api, asked } = authApiAnsweringInTurn(...answers)

    expect(await api.logIn('test@example.com', 'secret')).toEqual({
      ok: false,
      reason: 'unavailable',
    })
    expect(asked).toHaveLength(answers.length)
  })

  it.each([401, 429, 500])('AC2: only a 403 is tried again, not %i', async (status) => {
    const { api, asked } = authApiAnsweringInTurn(() => new Response(null, { status }))

    await api.logIn('test@example.com', 'wrong')
    expect(asked).toEqual([LOGIN])
  })
})
