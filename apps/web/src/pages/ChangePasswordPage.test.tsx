import { act, render, screen, waitFor } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type {
  AuthApi,
  CurrentUser,
  PasswordChangeFailure,
  PasswordChangeResult,
} from '../auth/authApi'

const kitchen: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000004',
  name: 'Test Kitchen',
  email: 'kitchen@example.com',
  roles: ['KITCHEN'],
  mustChangePassword: false,
}
const gardener: CurrentUser = { ...kitchen, name: 'Test Gardener', roles: ['GARDENER'] }

const UNCERTAIN =
  'Der kom intet svar, så vi ved ikke, om adgangskoden er skiftet. Prøv den nye, hvis den gamle ikke virker.'

function fakeAuthApi(user: CurrentUser, overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: true as const, user })),
    changePassword: vi.fn(async (): Promise<PasswordChangeResult> => ({ ok: true, user })),
    logOut: vi.fn(async () => undefined),
    ...overrides,
  }
}

const failing = (reason: PasswordChangeFailure) => ({
  changePassword: vi.fn(async () => ({ ok: false as const, reason })),
})

/** Opens the app like `main.tsx`, so Vejning can warn before it is left. */
function open(path: string, authApi: AuthApi) {
  const router = createMemoryRouter([{ path: '*', element: <App authApi={authApi} /> }], {
    initialEntries: [path],
  })
  render(<RouterProvider router={router} />)
  return router
}

async function openFromProfileMenu() {
  await userEvent.click(await screen.findByRole('button', { name: /^Profil/ }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Skift adgangskode' }))
  await screen.findByRole('heading', { name: 'Skift adgangskode' })
}

const current = () => screen.getByLabelText('Nuværende adgangskode')
const next = () => screen.getByLabelText('Ny adgangskode')
const repeated = () => screen.getByLabelText('Gentag ny adgangskode')
const submit = () => userEvent.click(screen.getByRole('button', { name: 'Skift adgangskode' }))

async function fill(old = 'old-password', chosen = 'new-password', again = chosen) {
  await userEvent.type(current(), old)
  await userEvent.type(next(), chosen)
  await userEvent.type(repeated(), again)
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('changing one’s own password (US-AU-05)', () => {
  it('AC1: changed from the profile menu, and back on the page it was opened from', async () => {
    const authApi = fakeAuthApi(gardener)
    const router = open('/priser', authApi)
    await openFromProfileMenu()
    await fill()
    await submit()

    expect(
      await screen.findByText('Adgangskoden er skiftet, og dine andre enheder er logget ud'),
    ).toBeInTheDocument()
    expect(authApi.changePassword).toHaveBeenCalledExactlyOnceWith('old-password', 'new-password')
    expect(router.state.location.pathname).toBe('/priser')
  })

  it('does not speak of a temporary password, and says what happens to the other devices', async () => {
    open('/skift-adgangskode', fakeAuthApi(kitchen))

    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    expect(screen.queryByText(/midlertidig/i)).not.toBeInTheDocument()
    expect(screen.getByText('Du bliver logget ud på dine andre enheder.')).toBeInTheDocument()
  })

  it('«Annuller» goes back without saving, and what was typed is gone', async () => {
    const authApi = fakeAuthApi(gardener)
    const router = open('/priser', authApi)
    await openFromProfileMenu()
    await fill()
    await userEvent.click(screen.getByRole('button', { name: 'Annuller' }))

    expect(router.state.location.pathname).toBe('/priser')
    expect(authApi.changePassword).not.toHaveBeenCalled()
    await openFromProfileMenu()
    expect(current()).toHaveValue('')
    expect(next()).toHaveValue('')
  })

  it('opened again from the menu it still goes back to the first page', async () => {
    const router = open('/priser', fakeAuthApi(gardener))
    await openFromProfileMenu()
    await openFromProfileMenu()
    await userEvent.click(screen.getByRole('button', { name: 'Annuller' }))

    expect(router.state.location.pathname).toBe('/priser')
  })

  it('opened by its address it goes to the start page', async () => {
    const router = open('/skift-adgangskode', fakeAuthApi(kitchen))
    await userEvent.click(await screen.findByRole('button', { name: 'Annuller' }))

    expect(router.state.location.pathname).toBe('/koekken')
  })

  it('AC3: a wrong current password is said at the field, and nothing is changed', async () => {
    open('/skift-adgangskode', fakeAuthApi(kitchen, failing('wrong-current')))
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Den nuværende adgangskode er forkert.',
    )
    expect(current()).toHaveValue('')
    expect(next()).toHaveValue('new-password')
  })

  it('AC3: after too many attempts the user is told to wait', async () => {
    open('/skift-adgangskode', fakeAuthApi(kitchen, failing('blocked')))
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent('For mange forsøg.')
  })

  it.each([
    ['short', 'short', 'Den nye adgangskode skal have mindst 8 tegn.'],
    ['new-password', 'new-pasword', 'De to nye adgangskoder er ikke ens.'],
    ['old-password', 'old-password', 'Den nye adgangskode skal være en anden end den nuværende.'],
  ])('says what is wrong without asking the server: %s, %s', async (chosen, again, text) => {
    const authApi = fakeAuthApi(kitchen)
    open('/skift-adgangskode', authApi)
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill('old-password', chosen, again)
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(text)
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })

  it('another user has logged in in another tab: the passwords are not sent', async () => {
    const authApi = fakeAuthApi(kitchen)
    open('/skift-adgangskode', authApi)
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    vi.mocked(authApi.currentUser).mockResolvedValue({ ...gardener, id: 'someone-else' })
    await fill()
    await submit()

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(authApi.changePassword).not.toHaveBeenCalled()
  })
})

describe('changing one’s own password without an answer (US-AU-05)', () => {
  it('no answer: says that it may be changed, and never that it is not', async () => {
    open('/skift-adgangskode', fakeAuthApi(kitchen, failing('no-answer')))
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    await submit()

    expect(await screen.findByText(UNCERTAIN)).toBeInTheDocument()
    expect(screen.queryByText(/er ikke skiftet/)).not.toBeInTheDocument()
    expect(current()).toHaveValue('old-password')
  })

  it('it was changed and the session has a new id: the login page says to try the new one', async () => {
    const authApi = fakeAuthApi(kitchen, failing('no-answer'))
    open('/skift-adgangskode', authApi)
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    await submit()
    await screen.findByText(UNCERTAIN)

    vi.mocked(authApi.currentUser).mockResolvedValue(null)
    await submit()

    await screen.findByRole('button', { name: 'Log ind' })
    expect(screen.getByText(UNCERTAIN)).toBeInTheDocument()

    await userEvent.type(screen.getByLabelText('E-mail'), kitchen.email)
    await userEvent.type(screen.getByLabelText('Adgangskode'), 'new-password')
    await userEvent.click(screen.getByRole('button', { name: 'Log ind' }))
    await openFromProfileMenu()
    expect(screen.queryByText(UNCERTAIN)).not.toBeInTheDocument()
  })

  it('the user has gone to another page: they are told there', async () => {
    let answer: (result: PasswordChangeResult) => void = () => {}
    const authApi = fakeAuthApi(gardener, {
      changePassword: vi.fn(() => new Promise<PasswordChangeResult>((done) => (answer = done))),
    })
    const router = open('/skift-adgangskode', authApi)
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    await submit()
    await userEvent.click(screen.getByRole('link', { name: 'Priser' }))
    await waitFor(() => expect(authApi.changePassword).toHaveBeenCalled())
    await act(async () => answer({ ok: false, reason: 'no-answer' }))

    expect(await screen.findByText(UNCERTAIN)).toBeInTheDocument()
    expect(router.state.location.pathname).toBe('/priser')
  })

  it('no connection from the start: the page says so, and it goes away when it returns', async () => {
    const online = vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
    open('/skift-adgangskode', fakeAuthApi(kitchen))
    await screen.findByRole('heading', { name: 'Skift adgangskode' })

    expect(screen.getByText(/^Der er ingen forbindelse\./)).toBeInTheDocument()
    await fill()

    online.mockReturnValue(true)
    act(() => void window.dispatchEvent(new Event('online')))
    await waitFor(() =>
      expect(screen.queryByText(/^Der er ingen forbindelse\./)).not.toBeInTheDocument(),
    )
    expect(current()).toHaveValue('old-password')
  })

  it('no connection when saving: nothing is sent, and what was typed is still there', async () => {
    const authApi = fakeAuthApi(kitchen)
    open('/skift-adgangskode', authApi)
    await screen.findByRole('heading', { name: 'Skift adgangskode' })
    await fill()
    vi.mocked(authApi.currentUser).mockResolvedValue('unreachable')
    await submit()

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Adgangskoden er ikke skiftet. Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
    )
    expect(authApi.changePassword).not.toHaveBeenCalled()
    expect(current()).toHaveValue('old-password')
    expect(next()).toHaveValue('new-password')
    expect(repeated()).toHaveValue('new-password')

    await submit()
    expect(await screen.findByText(/^Stadig ingen forbindelse\./)).toBeInTheDocument()
  })
})
