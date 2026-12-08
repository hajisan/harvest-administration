import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { User, UsersApi, UsersResult } from '../users/usersApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['GARDENER', 'ADMIN'],
  mustChangePassword: false,
}

const colleague: User = {
  id: '00000000-0000-0000-0000-000000000002',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  active: true,
  mustChangePassword: false,
}

function ok<T>(value: T): UsersResult<T> {
  return { ok: true, value }
}

function fakeAuthApi(user: CurrentUser = me): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

function fakeUsersApi(overrides: Partial<UsersApi> = {}): UsersApi {
  return {
    list: vi.fn(async () => ok<User[]>([{ ...me, active: true }, colleague])),
    create: vi.fn(async (user) =>
      ok<User>({
        id: 'new-id',
        name: user.name,
        email: user.email,
        roles: user.roles,
        active: true,
        mustChangePassword: true,
      }),
    ),
    changeRoles: vi.fn(async (id: string, roles: Role[]) => ok<User>({ ...colleague, id, roles })),
    changeActive: vi.fn(async (id: string, active: boolean) =>
      ok<User>({ ...colleague, id, active }),
    ),
    resetPassword: vi.fn(async (id: string) =>
      ok<User>({ ...colleague, id, mustChangePassword: true }),
    ),
    ...overrides,
  }
}

function renderAdmin(usersApi: UsersApi, authApi: AuthApi = fakeAuthApi(), path = '/admin') {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App authApi={authApi} usersApi={usersApi} />
    </MemoryRouter>,
  )
}

async function fillNewUser(name: string, email: string, password: string, roles: string[]) {
  fireEvent.click(await screen.findByRole('button', { name: 'Ny bruger' }))
  const form = screen.getByRole('form', { name: 'Ny bruger' })
  fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: name } })
  fireEvent.change(within(form).getByLabelText('E-mail'), { target: { value: email } })
  fireEvent.change(within(form).getByLabelText('Midlertidig adgangskode'), {
    target: { value: password },
  })
  roles.forEach((role) => fireEvent.click(within(form).getByLabelText(role)))
  fireEvent.click(within(form).getByRole('button', { name: 'Opret bruger' }))
}

describe('user administration (US-AU-02)', () => {
  it('AC1: an admin creates a user with the roles gardener and administrator', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)

    await fillNewUser('New Gardener', 'new@example.com', 'temporary-pw', [
      'Gartner',
      'Administrator',
    ])

    const card = await screen.findByRole('listitem', { name: 'New Gardener' })
    expect(within(card).getByText('Gartner')).toBeInTheDocument()
    expect(within(card).getByText('Administrator')).toBeInTheDocument()
    expect(usersApi.create).toHaveBeenCalledWith({
      name: 'New Gardener',
      email: 'new@example.com',
      temporaryPassword: 'temporary-pw',
      roles: ['GARDENER', 'ADMIN'],
    })
    expect(screen.getByRole('status')).toHaveTextContent('New Gardener er oprettet')
  })

  it('#83 AC2: Enter in the password field creates the user', async () => {
    const user = userEvent.setup()
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)

    await user.click(await screen.findByRole('button', { name: 'Ny bruger' }))
    const form = screen.getByRole('form', { name: 'Ny bruger' })
    await user.type(within(form).getByLabelText('Navn'), 'New Kitchen')
    await user.type(within(form).getByLabelText('E-mail'), 'kitchen@example.com')
    await user.click(within(form).getByLabelText('Køkken'))
    await user.type(within(form).getByLabelText('Midlertidig adgangskode'), 'temporary-pw{Enter}')

    expect(await screen.findByRole('listitem', { name: 'New Kitchen' })).toBeInTheDocument()
    expect(usersApi.create).toHaveBeenCalledWith({
      name: 'New Kitchen',
      email: 'kitchen@example.com',
      temporaryPassword: 'temporary-pw',
      roles: ['KITCHEN'],
    })
  })

  it('a new user needs at least one role', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)

    await fillNewUser('No Role', 'none@example.com', 'temporary-pw', [])

    expect(await screen.findByRole('alert')).toHaveTextContent('Vælg mindst én rolle.')
    expect(usersApi.create).not.toHaveBeenCalled()
  })

  it('AC4: an e-mail that already exists is rejected with a clear message', async () => {
    renderAdmin(
      fakeUsersApi({
        create: vi.fn(async () => ({ ok: false as const, reason: 'email-taken' as const })),
      }),
    )

    await fillNewUser('Copy', 'gardener@example.com', 'temporary-pw', ['Køkken'])

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der findes allerede en bruger med den e-mail.',
    )
    expect(screen.getByRole('form', { name: 'Ny bruger' })).toBeInTheDocument()
  })

  it('AC3: a user without the admin role is sent to their own start page', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi, fakeAuthApi({ ...me, roles: ['KITCHEN'] }))

    expect(await screen.findByRole('heading', { name: 'Bestillinger' })).toBeInTheDocument()
    expect(usersApi.list).not.toHaveBeenCalled()
  })

  it('AC5: deactivating asks for confirmation and marks the user as deactivated', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)
    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })

    fireEvent.click(within(card).getByRole('button', { name: 'Deaktiver' }))
    expect(usersApi.changeActive).not.toHaveBeenCalled()
    expect(within(card).getByText(/historikken bevares/)).toBeInTheDocument()
    fireEvent.click(within(card).getByRole('button', { name: 'Ja, deaktiver' }))

    expect(await within(card).findByText('Deaktiveret')).toBeInTheDocument()
    expect(usersApi.changeActive).toHaveBeenCalledWith(colleague.id, false)
    expect(within(card).getByRole('button', { name: 'Genaktiver' })).toBeInTheDocument()
  })

  it('an admin cannot deactivate themselves or remove their own admin role', async () => {
    renderAdmin(fakeUsersApi())
    const ownCard = await screen.findByRole('listitem', { name: 'Test Admin' })

    expect(within(ownCard).queryByRole('button', { name: 'Deaktiver' })).not.toBeInTheDocument()
    fireEvent.click(within(ownCard).getByRole('button', { name: 'Ret roller' }))

    expect(within(ownCard).getByLabelText('Administrator')).toBeDisabled()
    expect(within(ownCard).getByLabelText('Administrator')).toBeChecked()
  })

  it('warns before own roles change, and logs out afterwards', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)
    const ownCard = await screen.findByRole('listitem', { name: 'Test Admin' })

    fireEvent.click(within(ownCard).getByRole('button', { name: 'Ret roller' }))
    expect(
      within(ownCard).getByText('Du bliver logget ud, når dine egne roller ændres.'),
    ).toBeInTheDocument()
    fireEvent.click(within(ownCard).getByLabelText('Køkken'))
    fireEvent.click(within(ownCard).getByRole('button', { name: 'Gem roller' }))

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Dine roller er ændret. Log ind igen.')
    expect(usersApi.changeRoles).toHaveBeenCalledWith(me.id, ['GARDENER', 'KITCHEN', 'ADMIN'])
  })

  it('changes the roles of another user', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)
    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })

    fireEvent.click(within(card).getByRole('button', { name: 'Ret roller' }))
    fireEvent.click(within(card).getByLabelText('Gartner'))
    fireEvent.click(within(card).getByLabelText('Køkken'))
    fireEvent.click(within(card).getByRole('button', { name: 'Gem roller' }))

    await within(card).findByRole('button', { name: 'Ret roller' })
    expect(within(card).getByText('Køkken')).toBeInTheDocument()
    expect(within(card).queryByText('Gartner')).not.toBeInTheDocument()
    expect(usersApi.changeRoles).toHaveBeenCalledWith(colleague.id, ['KITCHEN'])
  })

  it('goes to the login page when the session has been ended', async () => {
    renderAdmin(
      fakeUsersApi({
        list: vi.fn(async () => ({ ok: false as const, reason: 'session-ended' as const })),
      }),
    )

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.getByRole('status')).toHaveTextContent('Du er blevet logget ud. Log ind igen.')
  })
})

describe('password reset (US-AU-03)', () => {
  it('AC1: an admin resets a password and is told the user is logged out', async () => {
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)
    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })

    fireEvent.click(within(card).getByRole('button', { name: 'Nulstil adgangskode' }))
    expect(within(card).getByText(/bliver logget ud på alle enheder/)).toBeInTheDocument()
    const form = within(card).getByRole('form', { name: 'Nulstil adgangskode for Test Gardener' })
    fireEvent.change(within(form).getByLabelText('Ny midlertidig adgangskode'), {
      target: { value: 'new-temporary' },
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Nulstil adgangskode' }))

    expect(await within(card).findByRole('status')).toHaveTextContent(
      'Adgangskoden er nulstillet. Test Gardener er logget ud',
    )
    expect(usersApi.resetPassword).toHaveBeenCalledWith(colleague.id, 'new-temporary')
    expect(within(card).getByText('Midlertidig adgangskode')).toBeInTheDocument()
    expect(within(card).queryByDisplayValue('new-temporary')).not.toBeInTheDocument()
  })

  it('#83 AC2: Enter in the password field resets the password', async () => {
    const user = userEvent.setup()
    const usersApi = fakeUsersApi()
    renderAdmin(usersApi)
    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })

    await user.click(within(card).getByRole('button', { name: 'Nulstil adgangskode' }))
    await user.type(
      within(card).getByLabelText('Ny midlertidig adgangskode'),
      'new-temporary{Enter}',
    )

    expect(await within(card).findByRole('status')).toHaveTextContent('Adgangskoden er nulstillet')
    expect(usersApi.resetPassword).toHaveBeenCalledWith(colleague.id, 'new-temporary')
  })

  it('AC2: a user who has not yet chosen their own password is marked', async () => {
    renderAdmin(
      fakeUsersApi({
        list: vi.fn(async () => ok<User[]>([{ ...colleague, mustChangePassword: true }])),
      }),
    )

    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })
    expect(within(card).getByText('Midlertidig adgangskode')).toBeInTheDocument()
  })

  it('an admin cannot reset their own password', async () => {
    renderAdmin(fakeUsersApi())
    const ownCard = await screen.findByRole('listitem', { name: 'Test Admin' })

    expect(
      within(ownCard).queryByRole('button', { name: 'Nulstil adgangskode' }),
    ).not.toBeInTheDocument()
  })

  it('keeps the form and shows the problem when the reset fails', async () => {
    renderAdmin(
      fakeUsersApi({
        resetPassword: vi.fn(async () => ({ ok: false as const, reason: 'invalid' as const })),
      }),
    )
    const card = await screen.findByRole('listitem', { name: 'Test Gardener' })

    fireEvent.click(within(card).getByRole('button', { name: 'Nulstil adgangskode' }))
    fireEvent.change(within(card).getByLabelText('Ny midlertidig adgangskode'), {
      target: { value: 'new-temporary' },
    })
    fireEvent.click(within(card).getByRole('button', { name: 'Nulstil adgangskode' }))

    expect(await within(card).findByRole('alert')).toHaveTextContent('8–64 tegn')
    expect(within(card).getByLabelText('Ny midlertidig adgangskode')).toHaveValue('new-temporary')
  })
})

describe('navigation between pages', () => {
  it('a gardener who is also admin gets a link to administration', async () => {
    renderAdmin(fakeUsersApi(), fakeAuthApi(), '/gartner')

    const nav = await screen.findByRole('navigation', { name: 'Sider' })
    fireEvent.click(within(nav).getByRole('link', { name: 'Administration' }))

    expect(await screen.findByRole('heading', { name: 'Brugere' })).toBeInTheDocument()
  })

  it('a user with one role gets no navigation', async () => {
    renderAdmin(fakeUsersApi(), fakeAuthApi({ ...me, roles: ['GARDENER'] }), '/gartner')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(screen.queryByRole('navigation')).not.toBeInTheDocument()
  })
})
