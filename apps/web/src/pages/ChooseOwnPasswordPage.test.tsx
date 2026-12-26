import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, PasswordChangeResult } from '../auth/authApi'

const withTemporaryPassword: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000003',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: true,
}

const withOwnPassword: CurrentUser = { ...withTemporaryPassword, mustChangePassword: false }

function fakeAuthApi(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    currentUser: vi.fn(async () => withTemporaryPassword),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async (): Promise<PasswordChangeResult> => ({
      ok: true,
      user: withOwnPassword,
    })),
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

async function choosePassword(current: string, next: string, repeated = next) {
  fireEvent.change(await screen.findByLabelText('Midlertidig adgangskode'), {
    target: { value: current },
  })
  fireEvent.change(screen.getByLabelText(/^Ny adgangskode/), { target: { value: next } })
  fireEvent.change(screen.getByLabelText('Gentag ny adgangskode'), { target: { value: repeated } })
  fireEvent.click(screen.getByRole('button', { name: 'Gem og fortsæt' }))
}

describe('choosing a new password (US-AU-03)', () => {
  it('AC2: a user with a temporary password must choose a new one right after login', async () => {
    const authApi = fakeAuthApi({
      currentUser: vi.fn(async () => null),
      logIn: vi.fn(async () => ({ ok: true as const, user: withTemporaryPassword })),
    })
    renderAt('/login', authApi)

    fireEvent.change(await screen.findByLabelText('E-mail'), {
      target: { value: 'gardener@example.com' },
    })
    fireEvent.change(screen.getByLabelText('Adgangskode'), { target: { value: 'temporary-pw' } })
    fireEvent.click(screen.getByRole('button', { name: 'Log ind' }))

    expect(
      await screen.findByRole('heading', { name: 'Vælg din egen adgangskode' }),
    ).toBeInTheDocument()
  })

  it('#83 AC2: Enter in the last field submits the new password', async () => {
    const user = userEvent.setup()
    const authApi = fakeAuthApi()
    renderAt('/', authApi)

    await user.type(await screen.findByLabelText('Midlertidig adgangskode'), 'temporary-pw')
    await user.type(screen.getByLabelText(/^Ny adgangskode/), 'my-own-password')
    await user.type(screen.getByLabelText('Gentag ny adgangskode'), 'my-own-password{Enter}')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(authApi.changePassword).toHaveBeenCalledWith('temporary-pw', 'my-own-password')
  })

  it('AC2: a user with a temporary password cannot open other pages', async () => {
    renderAt('/gartner', fakeAuthApi())

    expect(
      await screen.findByRole('heading', { name: 'Vælg din egen adgangskode' }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dagens høst' })).not.toBeInTheDocument()
  })

  it('AC2: after choosing a new password the user continues to their start page', async () => {
    const authApi = fakeAuthApi()
    renderAt('/', authApi)

    await choosePassword('temporary-pw', 'my-own-password')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(authApi.changePassword).toHaveBeenCalledWith('temporary-pw', 'my-own-password')
  })

  it('US-AU-05 AC5: each of the three passwords can be shown', async () => {
    renderAt('/skift-adgangskode', fakeAuthApi())

    expect(await screen.findAllByRole('button', { name: 'Vis adgangskode' })).toHaveLength(3)
  })

  it('US-AU-05: without an answer it says that either password may be the right one', async () => {
    renderAt(
      '/skift-adgangskode',
      fakeAuthApi({
        changePassword: vi.fn(async () => ({ ok: false as const, reason: 'no-answer' as const })),
      }),
    )

    await choosePassword('temporary-pw', 'my-own-password')

    expect(await screen.findByText(/vi ved ikke, om adgangskoden er skiftet/)).toBeInTheDocument()
  })

  it('refuses two new passwords that differ, without asking the server', async () => {
    const authApi = fakeAuthApi()
    renderAt('/skift-adgangskode', authApi)

    await choosePassword('temporary-pw', 'my-own-password', 'my-own-pasword')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'De to nye adgangskoder er ikke ens.',
    )
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('refuses keeping the temporary password, without asking the server', async () => {
    const authApi = fakeAuthApi()
    renderAt('/skift-adgangskode', authApi)

    await choosePassword('temporary-pw', 'temporary-pw')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Den nye adgangskode skal være en anden end den midlertidige.',
    )
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('says so when the temporary password is wrong, and stays on the page', async () => {
    renderAt(
      '/skift-adgangskode',
      fakeAuthApi({
        changePassword: vi.fn(async () => ({
          ok: false as const,
          reason: 'wrong-current' as const,
        })),
      }),
    )

    await choosePassword('wrong-pw', 'my-own-password')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Den midlertidige adgangskode er forkert.',
    )
    expect(screen.getByLabelText('Midlertidig adgangskode')).toHaveValue('')
    expect(screen.getByRole('heading', { name: 'Vælg din egen adgangskode' })).toBeInTheDocument()
  })

  it('goes to the login page when the session has been ended', async () => {
    renderAt(
      '/skift-adgangskode',
      fakeAuthApi({
        changePassword: vi.fn(async () => ({
          ok: false as const,
          reason: 'session-ended' as const,
        })),
      }),
    )

    await choosePassword('temporary-pw', 'my-own-password')

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Du er blevet logget ud. Log ind igen.')
  })

  it('the user can log out instead', async () => {
    const authApi = fakeAuthApi()
    renderAt('/skift-adgangskode', authApi)

    fireEvent.click(await screen.findByRole('button', { name: 'Log ud' }))

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(authApi.logOut).toHaveBeenCalledOnce()
  })
})
