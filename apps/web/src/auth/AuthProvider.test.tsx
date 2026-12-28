import { act, renderHook } from '@testing-library/react'
import { IDBFactory } from 'fake-indexeddb'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { createDeviceStore, type DeviceStore } from '../offline/deviceStore'
import { DeviceStoreContext } from '../offline/DeviceStoreContext'
import { lastUser, rememberUser } from '../offline/lastUser'
import type { AuthApi, CurrentUser } from './authApi'
import { useAuth, type AuthState } from './AuthContext'
import { AuthProvider } from './AuthProvider'

const gardener: CurrentUser = {
  id: 'gardener-1',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}
const colleague: CurrentUser = { ...gardener, id: 'gardener-2', name: 'Test Colleague' }
const admin: CurrentUser = { ...gardener, id: 'admin-1', name: 'Test Admin', roles: ['ADMIN'] }

type StartAnswer = Awaited<ReturnType<AuthApi['currentUser']>>

function held<T>() {
  let release: (value: T) => void = () => {}
  const promise = new Promise<T>((resolve) => (release = resolve))
  return { promise, release }
}

/** Long enough for the device store to be read and written, so a late change would be seen. */
const settle = () => act(() => new Promise<void>((resolve) => setTimeout(resolve, 20)))

/** The app has asked who is logged in, and the answer is held back until the test gives it. */
function startWaiting(loggingInAs: CurrentUser, store: DeviceStore) {
  const start = held<StartAnswer>()
  const api: AuthApi = {
    currentUser: vi.fn(() => start.promise),
    logIn: vi.fn(async () => ({ ok: true as const, user: loggingInAs })),
    changePassword: vi.fn<AuthApi['changePassword']>(),
    logOut: vi.fn(async () => undefined),
  }
  const { result } = renderHook(useAuth, {
    wrapper: ({ children }: { children: ReactNode }) => (
      <DeviceStoreContext value={store}>
        <AuthProvider api={api}>{children}</AuthProvider>
      </DeviceStoreContext>
    ),
  })
  return {
    auth: result,
    async logIn() {
      await act(() => result.current.logIn(loggingInAs.email, 'secret'))
      await settle()
    },
    async answerStart(answer: StartAnswer) {
      start.release(answer)
      await settle()
    },
  }
}

const newStore = () => createDeviceStore(new IDBFactory())

const startAnswers: [string, StartAnswer][] = [
  ['nobody is logged in', null],
  ['another user is logged in', colleague],
  ['the API cannot be reached', 'unreachable'],
]

describe('the answer to the question on start comes late (#183)', () => {
  it.each(startAnswers)(
    'AC1: a gardener who has logged in stays logged in when it says that %s',
    async (_, answer) => {
      const store = newStore()
      const app = startWaiting(gardener, store)

      await app.logIn()
      await app.answerStart(answer)

      expect(app.auth.current.user).toEqual(gardener)
      expect((await lastUser(store))?.id).toBe(gardener.id)
    },
  )

  it.each(startAnswers)(
    'AC1: an administrator who has logged in stays logged in when it says that %s',
    async (_, answer) => {
      const store = newStore()
      await rememberUser(store, colleague)
      const app = startWaiting(admin, store)

      await app.logIn()
      await app.answerStart(answer)

      expect(app.auth.current.user).toEqual(admin)
      expect(await lastUser(store)).toBeNull()
    },
  )

  it('AC1: the new user stays when the API cannot be reached and the device remembers another', async () => {
    const store = newStore()
    const remembersColleague = { ...store, recall: vi.fn(async () => colleague) as never }
    const app = startWaiting(gardener, remembersColleague)

    await app.logIn()
    await app.answerStart('unreachable')

    expect(app.auth.current.user).toEqual(gardener)
    expect((await lastUser(store))?.id).toBe(gardener.id)
  })

  it('AC1: the new user stays when the login comes while the device looks up the last gardener', async () => {
    const store = newStore()
    const lookup = held<CurrentUser>()
    const recall = vi.fn(() => lookup.promise)
    const app = startWaiting(gardener, { ...store, recall: recall as never })

    await app.answerStart('unreachable')
    expect(recall).toHaveBeenCalled()
    await app.logIn()
    lookup.release(colleague)
    await settle()

    expect(app.auth.current.user).toEqual(gardener)
    expect((await lastUser(store))?.id).toBe(gardener.id)
  })

  const endings: [string, (auth: AuthState) => Promise<void>][] = [
    ['has logged out', (auth) => auth.logOut()],
    ['was logged out by the server', async (auth) => auth.sessionEnded('session-ended')],
  ]
  it.each(
    endings.flatMap(([ending, end]) => startAnswers.map((s) => [ending, ...s, end] as const)),
  )('a user who %s stays logged out when it says that %s', async (_, __, answer, end) => {
    const store = newStore()
    const remembersColleague = { ...store, recall: vi.fn(async () => colleague) as never }
    const app = startWaiting(gardener, remembersColleague)

    await app.logIn()
    await act(() => end(app.auth.current))
    await app.answerStart(answer)

    expect(app.auth.current.user).toBeNull()
    expect(await lastUser(store)).toBeNull()
  })

  it('US-OF-02: opens with the last gardener when nobody has logged in meanwhile', async () => {
    const store = newStore()
    await rememberUser(store, colleague)
    const app = startWaiting(gardener, store)

    await app.answerStart('unreachable')

    expect(app.auth.current.user?.id).toBe(colleague.id)
  })
})
