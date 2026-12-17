import { describe, expect, it, vi } from 'vitest'
import { createApiClient } from '../api/client'
import type { paths } from '../api/schema'
import { createUsersApi } from './usersApi'

function usersApiAnswering(response: Response | Error) {
  const fetch = vi.fn<(request: Request) => Promise<Response>>(async () => {
    if (response instanceof Error) throw response
    return response
  })
  return { api: createUsersApi(createApiClient<paths>({ fetch })), fetch }
}

const user = {
  id: '00000000-0000-0000-0000-000000000002',
  name: 'New Gardener',
  email: 'new@example.com',
  roles: ['GARDENER', 'ADMIN'],
  active: true,
}

const newUser = {
  name: 'New Gardener',
  email: 'new@example.com',
  temporaryPassword: 'temporary-pw',
  roles: ['GARDENER' as const, 'ADMIN' as const],
}

describe('usersApi', () => {
  it('posts a new user and returns the created user', async () => {
    const { api, fetch } = usersApiAnswering(Response.json(user, { status: 201 }))

    expect(await api.create(newUser)).toEqual({ ok: true, value: user })
    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('POST')
    expect(new URL(request.url).pathname).toBe('/api/v1/users')
    expect(await request.json()).toEqual(newUser)
  })

  it('AC4: maps 409 on create to e-mail taken', async () => {
    const { api } = usersApiAnswering(Response.json({}, { status: 409 }))

    expect(await api.create(newUser)).toEqual({ ok: false, reason: 'email-taken' })
  })

  it('AC3: maps 403 to forbidden', async () => {
    const { api } = usersApiAnswering(new Response(null, { status: 403 }))

    expect(await api.list()).toEqual({ ok: false, reason: 'forbidden' })
  })

  it('maps 401 to an ended session', async () => {
    const { api } = usersApiAnswering(new Response(null, { status: 401 }))

    expect(await api.changeRoles(user.id, ['KITCHEN'])).toEqual({
      ok: false,
      reason: 'session-ended',
    })
  })

  it('maps 409 on a role change to own admin access', async () => {
    const { api } = usersApiAnswering(Response.json({}, { status: 409 }))

    expect(await api.changeRoles(user.id, ['GARDENER'])).toEqual({
      ok: false,
      reason: 'own-admin-access',
    })
  })

  it('#91 AC4: maps the last administrator 409 on a role change to last admin', async () => {
    const { api } = usersApiAnswering(
      Response.json(
        { detail: 'The organisation must keep at least one active administrator' },
        { status: 409 },
      ),
    )

    expect(await api.changeRoles(user.id, ['GARDENER'])).toEqual({
      ok: false,
      reason: 'last-admin',
    })
  })

  it('#91 AC4: maps the last administrator 409 on deactivation to last admin', async () => {
    const { api } = usersApiAnswering(
      Response.json(
        { detail: 'The organisation must keep at least one active administrator' },
        { status: 409 },
      ),
    )

    expect(await api.changeActive(user.id, false)).toEqual({ ok: false, reason: 'last-admin' })
  })

  it('maps 409 on deactivating oneself to own admin access', async () => {
    const { api } = usersApiAnswering(
      Response.json({ detail: 'You cannot deactivate yourself' }, { status: 409 }),
    )

    expect(await api.changeActive(user.id, false)).toEqual({
      ok: false,
      reason: 'own-admin-access',
    })
  })

  it('AC5: puts the active flag on the user', async () => {
    const { api, fetch } = usersApiAnswering(Response.json({ ...user, active: false }))

    await api.changeActive(user.id, false)

    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('PUT')
    expect(new URL(request.url).pathname).toBe(`/api/v1/users/${user.id}/active`)
    expect(await request.json()).toEqual({ active: false })
  })

  it('US-AU-03 AC1: puts the temporary password on the user', async () => {
    const { api, fetch } = usersApiAnswering(Response.json({ ...user, mustChangePassword: true }))

    await api.resetPassword(user.id, 'new-temporary')

    const request = fetch.mock.calls[0][0]
    expect(request.method).toBe('PUT')
    expect(new URL(request.url).pathname).toBe(`/api/v1/users/${user.id}/password`)
    expect(await request.json()).toEqual({ temporaryPassword: 'new-temporary' })
  })

  it('maps 409 on a password reset to own password', async () => {
    const { api } = usersApiAnswering(Response.json({}, { status: 409 }))

    expect(await api.resetPassword(user.id, 'new-temporary')).toEqual({
      ok: false,
      reason: 'own-password',
    })
  })

  it('maps a network error to unavailable', async () => {
    const { api } = usersApiAnswering(new TypeError('Failed to fetch'))

    expect(await api.list()).toEqual({ ok: false, reason: 'unavailable' })
  })
})
