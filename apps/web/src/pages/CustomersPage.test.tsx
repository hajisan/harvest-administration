import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type {
  Customer,
  CustomerInput,
  CustomersApi,
  CustomersResult,
} from '../customers/customersApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

function customer(name: string, invoiced = true, archived = false): Customer {
  return { id: idOf(name), name, invoiced, archived }
}

/** Without spaces, because the card's accessible name comes from aria-labelledby with this id. */
function idOf(name: string) {
  return `id-${name.replaceAll(' ', '-')}`
}

function ok<T>(value: T): CustomersResult<T> {
  return { ok: true, value }
}

function fakeAuthApi(): AuthApi {
  return {
    currentUser: vi.fn(async () => me),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

function fakeCustomersApi(
  existing: Customer[] = [],
  overrides: Partial<CustomersApi> = {},
): CustomersApi {
  const byId = (id: string) => existing.find((c) => c.id === id) ?? customer(id)
  return {
    list: vi.fn(async () => ok(existing)),
    create: vi.fn(async (input: CustomerInput) =>
      ok<Customer>({ id: crypto.randomUUID(), archived: false, ...input }),
    ),
    change: vi.fn(async (id: string, input: CustomerInput) =>
      ok<Customer>({ ...byId(id), ...input }),
    ),
    archive: vi.fn(async (id: string) => ok<Customer>({ ...byId(id), archived: true })),
    restore: vi.fn(async (id: string) => ok<Customer>({ ...byId(id), archived: false })),
    ...overrides,
  }
}

function renderCustomers(api: CustomersApi) {
  render(
    <MemoryRouter initialEntries={['/admin/kunder']}>
      <App authApi={fakeAuthApi()} customersApi={api} />
    </MemoryRouter>,
  )
}

describe('customers (US-MD-02)', () => {
  it('AC1: the list shows Restaurant A, Restaurant B and Farm shop with their invoicing', async () => {
    renderCustomers(
      fakeCustomersApi([
        customer('Farm shop', false),
        customer('Restaurant A'),
        customer('Restaurant B'),
      ]),
    )

    const farmShop = await screen.findByRole('listitem', { name: 'Farm shop' })
    expect(within(farmShop).getByText('Faktureres ikke')).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: 'Restaurant A' })).getByText('Faktureres'),
    ).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: 'Restaurant B' })).getByText('Faktureres'),
    ).toBeInTheDocument()
  })

  it('AC1: a customer is marked as not invoiced', async () => {
    const api = fakeCustomersApi([customer('Restaurant A')])
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ret Restaurant A' }))
    const form = screen.getByRole('form', { name: 'Ret Restaurant A' })
    await userEvent.click(within(form).getByLabelText('Faktureres'))
    await userEvent.click(within(form).getByRole('button', { name: 'Gem' }))

    expect(api.change).toHaveBeenCalledWith(idOf('Restaurant A'), {
      name: 'Restaurant A',
      invoiced: false,
    })
    const card = await screen.findByRole('listitem', { name: 'Restaurant A' })
    expect(within(card).getByText('Faktureres ikke')).toBeInTheDocument()
  })

  it('AC2: an admin creates a customer, invoiced from the start', async () => {
    const api = fakeCustomersApi()
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })
    expect(within(form).getByLabelText('Faktureres')).toBeChecked()
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: ' Restaurant C ' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Gem' }))

    expect(api.create).toHaveBeenCalledWith({ name: 'Restaurant C', invoiced: true })
    expect(await screen.findByRole('status')).toHaveTextContent('Restaurant C er gemt.')
    expect(screen.getByRole('listitem', { name: 'Restaurant C' })).toBeInTheDocument()
  })

  it('a customer needs a name', async () => {
    const api = fakeCustomersApi()
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    await userEvent.click(screen.getByRole('button', { name: 'Gem' }))

    expect(screen.getByRole('alert')).toHaveTextContent('Skriv kundens navn.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('a name that is taken is explained', async () => {
    const api = fakeCustomersApi([], {
      create: vi.fn(async () => ({ ok: false as const, reason: 'name-taken' as const })),
    })
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    fireEvent.change(screen.getByLabelText('Navn'), { target: { value: 'Restaurant A' } })
    await userEvent.click(screen.getByRole('button', { name: 'Gem' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der findes allerede en kunde med det navn.',
    )
  })

  it('AC3: an archived customer disappears from the list and can be shown and restored', async () => {
    const api = fakeCustomersApi([customer('Restaurant A'), customer('Restaurant B')])
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Arkivér Restaurant B' }))

    expect(api.archive).toHaveBeenCalledWith(idOf('Restaurant B'))
    expect(await screen.findByRole('status')).toHaveTextContent('Restaurant B er arkiveret.')
    expect(screen.queryByRole('listitem', { name: 'Restaurant B' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByLabelText('Vis arkiverede (1)'))
    const archived = screen.getByRole('listitem', { name: 'Restaurant B' })
    expect(within(archived).getByText('Arkiveret')).toBeInTheDocument()
    await userEvent.click(within(archived).getByRole('button', { name: 'Genskab Restaurant B' }))

    expect(api.restore).toHaveBeenCalledWith(idOf('Restaurant B'))
    expect(await screen.findByRole('status')).toHaveTextContent('Restaurant B er genskabt.')
  })

  it('the menu leads to the customers', async () => {
    renderCustomers(fakeCustomersApi())

    expect(await screen.findByRole('link', { name: 'Kunder' })).toHaveAttribute(
      'href',
      '/admin/kunder',
    )
    expect(screen.getByRole('heading', { name: 'Kunder' })).toBeInTheDocument()
  })
})
