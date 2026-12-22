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
import { tagColours, type TagColour } from '../customers/tagColours'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

function customer(
  name: string,
  invoiced = true,
  archived = false,
  tagColour: TagColour = 'BLAABAER',
): Customer {
  return { id: idOf(name), name, invoiced, deliveryFeeApplies: false, archived, tagColour }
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
    list: vi.fn(async () => ({ ok: true as const, value: existing })),
    create: vi.fn(async (input: CustomerInput) =>
      ok<Customer>({
        id: crypto.randomUUID(),
        archived: false,
        ...input,
        deliveryFeeApplies: input.deliveryFeeApplies ?? false,
        tagColour: input.tagColour ?? 'BLAABAER',
      }),
    ),
    change: vi.fn(async (id: string, input: CustomerInput) => {
      const current = byId(id)
      return ok<Customer>({
        ...current,
        ...input,
        deliveryFeeApplies: input.deliveryFeeApplies ?? current.deliveryFeeApplies,
        tagColour: input.tagColour ?? current.tagColour,
      })
    }),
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

/** Opens the customer in the detail panel by tapping its row. */
async function chooseCustomer(name: string) {
  const row = await screen.findByRole('listitem', { name })
  await userEvent.click(within(row).getByRole('button'))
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

    await chooseCustomer('Restaurant A')
    const form = screen.getByRole('form', { name: 'Ret Restaurant A' })
    await userEvent.click(within(form).getByRole('switch', { name: 'Faktureres hver måned' }))
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.change).toHaveBeenCalledWith(idOf('Restaurant A'), {
      name: 'Restaurant A',
      invoiced: false,
      deliveryFeeApplies: false,
      tagColour: 'BLAABAER',
    })
    const card = await screen.findByRole('listitem', { name: 'Restaurant A' })
    expect(within(card).getByText('Faktureres ikke')).toBeInTheDocument()
  })

  it('AC2: an admin creates a customer, invoiced from the start', async () => {
    const api = fakeCustomersApi()
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })
    expect(within(form).getByRole('switch', { name: 'Faktureres hver måned' })).toBeChecked()
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: ' Restaurant C ' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.create).toHaveBeenCalledWith({
      name: 'Restaurant C',
      invoiced: true,
      deliveryFeeApplies: false,
      tagColour: 'BLAABAER',
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Restaurant C er gemt')
    expect(screen.getByRole('listitem', { name: 'Restaurant C' })).toBeInTheDocument()
  })

  it('#162: the list shows which customers can get a delivery fee', async () => {
    const withFee = { ...customer('Restaurant A'), deliveryFeeApplies: true }
    const farmShop = { ...customer('Farm shop', false), deliveryFeeApplies: true }
    renderCustomers(fakeCustomersApi([withFee, customer('Restaurant B'), farmShop]))

    const row = await screen.findByRole('listitem', { name: 'Restaurant A' })
    expect(within(row).getByText('Faktureres, med leveringsgebyr')).toBeInTheDocument()
    const without = screen.getByRole('listitem', { name: 'Restaurant B' })
    expect(within(without).getByText('Faktureres')).toBeInTheDocument()
    // The fee is only for customers that are invoiced, so nothing is said about it here.
    const notInvoiced = screen.getByRole('listitem', { name: 'Farm shop' })
    expect(within(notInvoiced).getByText('Faktureres ikke')).toBeInTheDocument()
  })

  it('US-PR-07 AC8: an admin turns on «Kan få leveringsgebyr» when creating a customer', async () => {
    const api = fakeCustomersApi()
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })
    const feeSwitch = within(form).getByRole('switch', { name: 'Kan få leveringsgebyr' })
    expect(feeSwitch).not.toBeChecked()
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Restaurant C' } })
    await userEvent.click(feeSwitch)
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.create).toHaveBeenCalledWith({
      name: 'Restaurant C',
      invoiced: true,
      deliveryFeeApplies: true,
      tagColour: 'BLAABAER',
    })
  })

  it('US-PR-07 AC8: an admin turns «Kan få leveringsgebyr» off when editing a customer', async () => {
    const api = fakeCustomersApi([{ ...customer('Restaurant A'), deliveryFeeApplies: true }])
    renderCustomers(api)

    await chooseCustomer('Restaurant A')
    const form = screen.getByRole('form', { name: 'Ret Restaurant A' })
    const feeSwitch = within(form).getByRole('switch', { name: 'Kan få leveringsgebyr' })
    expect(feeSwitch).toBeChecked()
    await userEvent.click(feeSwitch)
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.change).toHaveBeenCalledWith(
      idOf('Restaurant A'),
      expect.objectContaining({ deliveryFeeApplies: false }),
    )
  })

  it('a customer needs a name', async () => {
    const api = fakeCustomersApi()
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    await userEvent.click(screen.getByRole('button', { name: 'Gem kunde' }))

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
    await userEvent.click(screen.getByRole('button', { name: 'Gem kunde' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der findes allerede en kunde med det navn.',
    )
  })

  it('AC3: an archived customer disappears from the list and can be shown and restored', async () => {
    const api = fakeCustomersApi([customer('Restaurant A'), customer('Restaurant B')])
    renderCustomers(api)

    await chooseCustomer('Restaurant B')
    await userEvent.click(screen.getByRole('button', { name: 'Arkivér Restaurant B' }))

    expect(api.archive).toHaveBeenCalledWith(idOf('Restaurant B'))
    expect(await screen.findByRole('status')).toHaveTextContent('Restaurant B er arkiveret')
    expect(screen.queryByRole('listitem', { name: 'Restaurant B' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('switch', { name: 'Vis arkiverede (1)' }))
    const archived = screen.getByRole('listitem', { name: 'Restaurant B' })
    expect(within(archived).getByText('Arkiveret, faktureres')).toBeInTheDocument()
    await chooseCustomer('Restaurant B')
    await userEvent.click(screen.getByRole('button', { name: 'Genskab Restaurant B' }))

    expect(api.restore).toHaveBeenCalledWith(idOf('Restaurant B'))
    expect(await screen.findByText('Restaurant B er genskabt')).toBeInTheDocument()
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

describe('customer tag (US-MD-07)', () => {
  const restaurantA = customer('Restaurant A', true, false, 'BLAABAER')
  const restaurantB = customer('Restaurant B', true, false, 'KOBBER')

  function colourRadio(name: string) {
    return within(screen.getByRole('radiogroup', { name: 'Mærke' })).getByRole('radio', { name })
  }

  it('AC1: an admin chooses the colour of a new customer', async () => {
    const api = fakeCustomersApi([restaurantA, restaurantB])
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Gårdbutik' } })
    await userEvent.click(colourRadio('Lyng'))
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.create).toHaveBeenCalledWith({
      name: 'Gårdbutik',
      invoiced: true,
      deliveryFeeApplies: false,
      tagColour: 'LYNG',
    })
  })

  it("AC1: an admin changes a customer's colour, and the tag shows its letter in that colour", async () => {
    const api = fakeCustomersApi([restaurantA, restaurantB])
    renderCustomers(api)

    await chooseCustomer('Restaurant A')
    const form = screen.getByRole('form', { name: 'Ret Restaurant A' })
    expect(colourRadio('Blåbær')).toHaveAttribute('aria-checked', 'true')
    await userEvent.click(colourRadio('Muld'))
    expect(colourRadio('Muld')).toHaveAttribute('aria-checked', 'true')
    expect(form.querySelector('.hv-cust-lg')).toHaveClass('hv-cust-muld')
    expect(form.querySelector('.hv-cust-lg')).toHaveTextContent('RRestaurant A')
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(api.change).toHaveBeenCalledWith(idOf('Restaurant A'), {
      name: 'Restaurant A',
      invoiced: true,
      deliveryFeeApplies: false,
      tagColour: 'MULD',
    })
  })

  it("AC1: the list shows each customer's disc in its colour", async () => {
    renderCustomers(fakeCustomersApi([restaurantA, restaurantB]))

    const row = await screen.findByRole('listitem', { name: 'Restaurant B' })
    expect(row.querySelector('.hv-disc-kobber')).toHaveTextContent('R')
  })

  it('AC2: a new customer is offered the first free colour', async () => {
    renderCustomers(
      fakeCustomersApi([restaurantA, customer('Restaurant B', true, false, 'HINDBAER')]),
    )

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))

    expect(colourRadio('Kobber')).toHaveAttribute('aria-checked', 'true')
  })

  it('AC3: colours other active customers have are listed, not offered', async () => {
    const archived = customer('Old restaurant', true, true, 'FJORD')
    renderCustomers(fakeCustomersApi([restaurantA, restaurantB, archived]))

    await chooseCustomer('Restaurant A')

    const radios = within(screen.getByRole('radiogroup', { name: 'Mærke' })).getAllByRole('radio')
    expect(radios.map((radio) => radio.textContent)).toEqual([
      'RBlåbær',
      'RHindbær',
      'RFjord',
      'RLyng',
      'RMuld',
      'RHimmel',
      'RSolsikke',
    ])
    const taken = screen.getByRole('list', { name: 'Bruges af andre kunder' })
    expect(
      within(taken)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['RKobberRestaurant B'])
  })

  it('AC3: a colour taken in the meantime is rejected with a clear message', async () => {
    const api = fakeCustomersApi([restaurantA], {
      create: vi.fn(async () => ({ ok: false as const, reason: 'colour-taken' as const })),
    })
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Restaurant C' } })
    await userEvent.click(within(form).getByRole('button', { name: 'Gem kunde' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'En anden kunde har lige fået den farve. Vælg en anden.',
    )
  })

  it('AC4: with eight active customers, a new one cannot get a colour', async () => {
    const names = ['A', 'B', 'C', 'D', 'E', 'F', 'G', 'H']
    const eight = names.map((letter, index) =>
      customer(`Restaurant ${letter}`, true, false, tagColours[index].key),
    )
    const api = fakeCustomersApi(eight, {
      create: vi.fn(async () => ({ ok: false as const, reason: 'too-many' as const })),
    })
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny kunde' }))
    const form = screen.getByRole('form', { name: 'Ny kunde' })

    expect(within(form).queryByRole('radiogroup')).not.toBeInTheDocument()
    expect(within(form).getByRole('status')).toHaveTextContent(
      'Der kan højst være otte aktive kunder. Arkivér en kunde først.',
    )
  })

  it('AC4: restoring a ninth active customer is rejected with a clear message', async () => {
    const api = fakeCustomersApi([restaurantA, customer('Old restaurant', true, true)], {
      restore: vi.fn(async () => ({ ok: false as const, reason: 'too-many' as const })),
    })
    renderCustomers(api)

    await userEvent.click(await screen.findByRole('switch', { name: 'Vis arkiverede (1)' }))
    await chooseCustomer('Old restaurant')
    await userEvent.click(screen.getByRole('button', { name: 'Genskab Old restaurant' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der kan højst være otte aktive kunder. Arkivér en kunde først.',
    )
  })
})
