import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Customer, CustomersApi } from '../customers/customersApi'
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
    linkToCustomer: vi.fn(async (id: string, customerId: string | null) =>
      ok<User>({ ...kitchenUser, id, customerId: customerId ?? undefined }),
    ),
    ...overrides,
  }
}

const restaurantA: Customer = {
  id: '00000000-0000-0000-0000-00000000000a',
  name: 'Restaurant A',
  invoiced: true,
  archived: false,
}

const restaurantB: Customer = {
  id: '00000000-0000-0000-0000-00000000000b',
  name: 'Restaurant B',
  invoiced: true,
  archived: false,
}

const kitchenUser: User = {
  id: '00000000-0000-0000-0000-000000000003',
  name: 'Test Kitchen',
  email: 'kitchen@example.com',
  roles: ['KITCHEN'],
  active: true,
  mustChangePassword: false,
}

function fakeCustomersApi(customers: Customer[] = [restaurantA, restaurantB]): CustomersApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, value: customers })),
    create: vi.fn(),
    change: vi.fn(),
    archive: vi.fn(),
    restore: vi.fn(),
  }
}

function renderAdmin(
  usersApi: UsersApi,
  authApi: AuthApi = fakeAuthApi(),
  path = '/admin',
  customersApi: CustomersApi = fakeCustomersApi(),
) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App authApi={authApi} usersApi={usersApi} customersApi={customersApi} />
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

    expect(await screen.findByRole('heading', { name: 'Bestilling' })).toBeInTheDocument()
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
  it('a gardener who is also admin reaches the users from the gear and the settings menu', async () => {
    renderAdmin(fakeUsersApi(), fakeAuthApi(), '/gartner')

    expect(await screen.findByRole('link', { name: 'Indstillinger' })).toHaveAttribute(
      'href',
      '/admin/afgroeder',
    )
    const tabs = screen.getByRole('navigation', { name: 'Skærme' })
    expect(within(tabs).queryByRole('link', { name: 'Brugere' })).not.toBeInTheDocument()
  })

  it('a kitchen user gets only the order tab and no gear', async () => {
    renderAdmin(fakeUsersApi(), fakeAuthApi({ ...me, roles: ['KITCHEN'] }), '/koekken')

    expect(await screen.findByRole('heading', { name: 'Bestilling' })).toBeInTheDocument()
    const tabs = screen.getByRole('navigation', { name: 'Skærme' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Bestilling'])
    expect(screen.queryByRole('link', { name: 'Indstillinger' })).not.toBeInTheDocument()
  })

  it('a gardener without admin gets tabs for their harvest and the price list, and no gear', async () => {
    renderAdmin(fakeUsersApi(), fakeAuthApi({ ...me, roles: ['GARDENER'] }), '/gartner')

    const tabs = await screen.findByRole('navigation', { name: 'Skærme' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Dagens høst', 'Priser'])
    expect(screen.queryByRole('link', { name: 'Indstillinger' })).not.toBeInTheDocument()
  })
})

describe('kitchen user and customer (US-MD-02 AC4)', () => {
  function withUsers(...users: User[]) {
    return fakeUsersApi({
      list: vi.fn(async () => ok<User[]>([{ ...me, active: true }, ...users])),
    })
  }

  it('AC4: an admin links a kitchen user to a customer, and the link is shown', async () => {
    const usersApi = withUsers(kitchenUser)
    renderAdmin(usersApi)

    const card = await screen.findByRole('listitem', { name: 'Test Kitchen' })
    expect(within(card).getByText('Ikke knyttet til et køkken')).toBeInTheDocument()
    await userEvent.click(within(card).getByRole('button', { name: 'Vælg køkken' }))
    await userEvent.selectOptions(within(card).getByLabelText('Køkken for kunden'), 'Restaurant B')
    await userEvent.click(within(card).getByRole('button', { name: 'Gem køkken' }))

    expect(usersApi.linkToCustomer).toHaveBeenCalledWith(kitchenUser.id, restaurantB.id)
    expect(await within(card).findByText('Køkken for Restaurant B')).toBeInTheDocument()
    expect(within(card).queryByText('Ikke knyttet til et køkken')).not.toBeInTheDocument()
  })

  it('AC4: only kitchen users can be linked to a customer', async () => {
    renderAdmin(withUsers(colleague, kitchenUser))

    const gardener = await screen.findByRole('listitem', { name: 'Test Gardener' })
    expect(within(gardener).queryByRole('button', { name: 'Vælg køkken' })).not.toBeInTheDocument()
    expect(within(gardener).queryByText('Ikke knyttet til et køkken')).not.toBeInTheDocument()
    const kitchen = screen.getByRole('listitem', { name: 'Test Kitchen' })
    expect(within(kitchen).getByRole('button', { name: 'Vælg køkken' })).toBeInTheDocument()
  })

  it('a kitchen user without a customer is marked in the list', async () => {
    renderAdmin(
      withUsers(kitchenUser, {
        ...kitchenUser,
        id: 'linked',
        name: 'Linked Kitchen',
        customerId: restaurantA.id,
      }),
    )

    const unlinked = await screen.findByRole('listitem', { name: 'Test Kitchen' })
    expect(within(unlinked).getByText('Ikke knyttet til et køkken')).toBeInTheDocument()
    const linked = screen.getByRole('listitem', { name: 'Linked Kitchen' })
    expect(await within(linked).findByText('Køkken for Restaurant A')).toBeInTheDocument()
  })

  it('archived customers cannot be chosen', async () => {
    const archived = { ...restaurantB, archived: true }
    renderAdmin(
      withUsers(kitchenUser),
      fakeAuthApi(),
      '/admin',
      fakeCustomersApi([restaurantA, archived]),
    )

    const card = await screen.findByRole('listitem', { name: 'Test Kitchen' })
    await userEvent.click(await within(card).findByRole('button', { name: 'Vælg køkken' }))

    const options = within(within(card).getByLabelText('Køkken for kunden')).getAllByRole('option')
    expect(options.map((option) => option.textContent)).toEqual([
      'Ikke knyttet til et køkken',
      'Restaurant A',
    ])
  })

  it('the link can be removed', async () => {
    const usersApi = withUsers({ ...kitchenUser, customerId: restaurantA.id })
    renderAdmin(usersApi)

    const card = await screen.findByRole('listitem', { name: 'Test Kitchen' })
    await userEvent.click(await within(card).findByRole('button', { name: 'Vælg køkken' }))
    await userEvent.selectOptions(
      within(card).getByLabelText('Køkken for kunden'),
      'Ikke knyttet til et køkken',
    )
    await userEvent.click(within(card).getByRole('button', { name: 'Gem køkken' }))

    expect(usersApi.linkToCustomer).toHaveBeenCalledWith(kitchenUser.id, null)
    expect(await within(card).findByText('Ikke knyttet til et køkken')).toBeInTheDocument()
  })

  it('shows why a link was refused', async () => {
    const usersApi = fakeUsersApi({
      list: vi.fn(async () => ok<User[]>([kitchenUser])),
      linkToCustomer: vi.fn(async () => ({
        ok: false as const,
        reason: 'cannot-link-customer' as const,
      })),
    })
    renderAdmin(usersApi)

    const card = await screen.findByRole('listitem', { name: 'Test Kitchen' })
    await userEvent.click(await within(card).findByRole('button', { name: 'Vælg køkken' }))
    await userEvent.selectOptions(within(card).getByLabelText('Køkken for kunden'), 'Restaurant A')
    await userEvent.click(within(card).getByRole('button', { name: 'Gem køkken' }))

    expect(await within(card).findByRole('alert')).toHaveTextContent(
      'Kun brugere med rollen Køkken kan knyttes til en kunde',
    )
  })
})
