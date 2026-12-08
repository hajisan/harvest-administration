import { fireEvent, render, screen } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import type { AuthApi, CurrentUser, LoginResult, Role } from './auth/authApi'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function fakeAuthApi(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    currentUser: vi.fn(async () => null),
    logIn: vi.fn(async (): Promise<LoginResult> => ({ ok: false, reason: 'wrong-credentials' })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
    ...overrides,
  }
}

function renderAt(path: string, authApi: AuthApi) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App authApi={authApi} />
    </MemoryRouter>,
  )
}

async function logInWith(email: string, password: string) {
  fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Adgangskode'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Log ind' }))
}

describe('login (US-AU-01)', () => {
  it('AC1: a gardener lands on the gardener start page after login', async () => {
    const authApi = fakeAuthApi({
      logIn: vi.fn(async () => ({ ok: true as const, user: userWith('GARDENER') })),
    })
    renderAt('/login', authApi)

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(authApi.logIn).toHaveBeenCalledWith('test@example.com', 'secret')
  })

  it('AC1: a kitchen user lands on the kitchen start page after login', async () => {
    const authApi = fakeAuthApi({
      logIn: vi.fn(async () => ({ ok: true as const, user: userWith('KITCHEN') })),
    })
    renderAt('/login', authApi)

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('heading', { name: 'Bestillinger' })).toBeInTheDocument()
  })

  it('AC1: a user with a session goes straight to their start page', async () => {
    renderAt('/', fakeAuthApi({ currentUser: vi.fn(async () => userWith('ADMIN')) }))

    expect(await screen.findByRole('heading', { name: 'Administration' })).toBeInTheDocument()
  })

  it('AC2: a wrong password shows a general error and clears the password', async () => {
    renderAt('/login', fakeAuthApi())

    await logInWith('test@example.com', 'wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent('Forkert e-mail eller adgangskode.')
    expect(screen.getByLabelText('Adgangskode')).toHaveValue('')
  })

  it('AC3: a blocked login tells the user to wait', async () => {
    renderAt(
      '/login',
      fakeAuthApi({
        logIn: vi.fn(async () => ({ ok: false as const, reason: 'blocked' as const })),
      }),
    )

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'For mange forsøg. Vent et par minutter, og prøv igen.',
    )
  })

  it('shows a connection error when the API cannot be reached', async () => {
    renderAt(
      '/login',
      fakeAuthApi({
        logIn: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
      }),
    )

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der er ingen forbindelse til serveren.',
    )
  })
})

describe('logout and protected pages (US-AU-01)', () => {
  it('AC4: logging out ends the session and returns to the login page', async () => {
    const authApi = fakeAuthApi({ currentUser: vi.fn(async () => userWith('GARDENER')) })
    renderAt('/gartner', authApi)

    fireEvent.click(await screen.findByRole('button', { name: 'Log ud' }))

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(authApi.logOut).toHaveBeenCalledOnce()
  })

  it('AC4: a protected page shows the login page without a session', async () => {
    renderAt('/gartner', fakeAuthApi())

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dagens høst' })).not.toBeInTheDocument()
  })

  it('stays logged in and says so when the logout could not be confirmed', async () => {
    const authApi = fakeAuthApi({
      currentUser: vi.fn(async () => userWith('GARDENER')),
      logOut: vi.fn(async () => {
        throw new Error('offline')
      }),
    })
    renderAt('/gartner', authApi)

    fireEvent.click(await screen.findByRole('button', { name: 'Log ud' }))

    expect(await screen.findByRole('alert')).toHaveTextContent('Du blev ikke logget ud')
    expect(screen.getByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
  })
})
