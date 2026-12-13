import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type {
  Weighing,
  WeighingInput,
  WeighingsApi,
  WeighingsFailure,
} from '../weighing/weighingsApi'

/** Sunday 13 December 2026, the day on the device. */
const TODAY = '2026-12-13'

const gardener: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}

function crop(id: string, name: string, containerIds: string[]): Crop {
  return { id, name, categoryId: 'leaves', containerIds, archived: false }
}

const spinach = crop('spinach', 'Spinat', ['tub'])
const kale = crop('kale', 'Grønkål', [])

const authApi: AuthApi = {
  currentUser: vi.fn(async () => gardener),
  logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
  changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
  logOut: vi.fn(async () => undefined),
}

const cropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({ ok: true as const, value: [spinach, kale] })),
  createCrop: vi.fn(),
  changeCrop: vi.fn(),
  archiveCrop: vi.fn(),
  restoreCrop: vi.fn(),
  listCategories: vi.fn(async () => ({ ok: true as const, value: [] })),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  listPlantFamilies: vi.fn(),
  createPlantFamily: vi.fn(),
  renamePlantFamily: vi.fn(),
}

const customersApi: CustomersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      { id: 'restaurant-a', name: 'Restaurant A', invoiced: true, archived: false },
      { id: 'farm-shop', name: 'Gårdbutik', invoiced: false, archived: false },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      { id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 },
      { id: 'tub', name: 'Kondibøtte', icon: 'TUB' as const, tareGrams: 130 },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

/** Answers like the API: the net weight is gross minus tare, and the price is copied or missing. */
function fakeWeighingsApi(
  options: { earlier?: Weighing[]; pricePerKg?: number; failure?: WeighingsFailure } = {},
) {
  const register = vi.fn(async (input: WeighingInput) => {
    if (options.failure) return { ok: false as const, reason: options.failure }
    const tare = input.containerId === 'tub' ? 130 : input.containerId === 'crate' ? 900 : 0
    const netGrams = input.grossGrams - tare * (input.containerCount ?? 0)
    const weighing: Weighing = {
      id: `weighing-${register.mock.calls.length}`,
      cropId: input.cropId,
      customerId: input.customerId,
      weighedOn: input.weighedOn ?? TODAY,
      ...(input.containerId ? { containerId: input.containerId } : {}),
      containerCount: input.containerCount ?? 0,
      tareGramsEach: tare,
      grossGrams: input.grossGrams,
      netGrams,
      ...(options.pricePerKg ? { pricePerKg: options.pricePerKg } : {}),
      priceStatus: options.pricePerKg ? 'PRICED' : 'MISSING',
      amount: options.pricePerKg ? (netGrams * options.pricePerKg) / 1000 : 0,
      createdAt: `${TODAY}T09:00:00Z`,
    }
    return { ok: true as const, value: weighing }
  })
  const api: WeighingsApi = {
    onDay: vi.fn(async () => ({ ok: true as const, value: options.earlier ?? [] })),
    register,
  }
  return { api, register }
}

function renderWeighing(api: WeighingsApi) {
  render(
    <MemoryRouter initialEntries={['/vejning']}>
      <App
        authApi={authApi}
        cropsApi={cropsApi}
        customersApi={customersApi}
        containersApi={containersApi}
        organisationApi={organisationApi}
        weighingsApi={api}
        weighingToday={TODAY}
      />
    </MemoryRouter>,
  )
}

/** "Tilføj", "Ny vejning uden bestilling", the crop and the customer, then "Start vejning". */
async function startDirectWeighing(cropName: string, customerName: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Ny vejning uden bestilling' }))
  const sheet = screen.getByRole('dialog', { name: 'Ny vejning uden bestilling' })
  await userEvent.selectOptions(within(sheet).getByLabelText('Afgrøde'), cropName)
  await userEvent.click(within(sheet).getByRole('radio', { name: customerName }))
  await userEvent.click(within(sheet).getByRole('button', { name: 'Start vejning' }))
}

async function typeOnKeypad(digits: string) {
  const keypad = screen.getByRole('group', { name: 'Taltastatur' })
  for (const digit of digits) {
    await userEvent.click(within(keypad).getByRole('button', { name: digit }))
  }
}

function weightField() {
  return screen.getByRole('textbox', { name: 'Tast bruttovægt' })
}

function net() {
  return screen.getByText('Netto').parentElement?.querySelector('output')
}

async function saveTo(customerName: string) {
  await userEvent.click(screen.getByRole('button', { name: `Gem vejning til ${customerName}` }))
}

describe('register a weighing with container tare (US-VE-01)', () => {
  it('AC1: 3 × deli tub of 130 g and 1.390 g gross is saved with 1.000 g net', async () => {
    const { api, register } = fakeWeighingsApi({ pricePerKg: 38 })
    renderWeighing(api)
    await startDirectWeighing('Spinat', 'Restaurant A')

    expect(screen.getByText('Til Restaurant A, uden bestilling')).toBeInTheDocument()
    expect(screen.getByRole('radio', { name: /Kondibøtte/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Flere' }))
    await userEvent.click(screen.getByRole('button', { name: 'Flere' }))
    await typeOnKeypad('1390')

    expect(weightField()).toHaveTextContent('1.390')
    expect(screen.getByText('Tara, 3 × kondibøtte')).toBeInTheDocument()
    expect(screen.getByText('− 390 g')).toBeInTheDocument()
    expect(net()).toHaveTextContent('1.000 g')

    await saveTo('Restaurant A')

    expect(register).toHaveBeenCalledWith({
      cropId: 'spinach',
      customerId: 'restaurant-a',
      containerId: 'tub',
      containerCount: 3,
      grossGrams: 1390,
      weighedOn: TODAY,
    })
    expect(await screen.findByText('1.000 g spinat til Restaurant A er gemt')).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Vejninger' })
    expect(within(list).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent('1.000 g')
  })

  it('AC2: without a container the net weight is the gross weight', async () => {
    const { api, register } = fakeWeighingsApi({ pricePerKg: 38 })
    renderWeighing(api)
    await startDirectWeighing('Spinat', 'Restaurant A')

    await userEvent.click(screen.getByRole('radio', { name: /Ingen beholder/ }))
    await typeOnKeypad('500')

    expect(screen.getByText('Tara, ingen beholder')).toBeInTheDocument()
    expect(net()).toHaveTextContent('500 g')
    expect(screen.queryByRole('group', { name: 'Antal på vægten' })).not.toBeInTheDocument()

    await saveTo('Restaurant A')

    expect(register).toHaveBeenCalledWith({
      cropId: 'spinach',
      customerId: 'restaurant-a',
      grossGrams: 500,
      weighedOn: TODAY,
    })
  })

  it('"Ingen beholder" is chosen first for a crop without containers', async () => {
    renderWeighing(fakeWeighingsApi().api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    expect(screen.getByRole('radio', { name: /Ingen beholder/ })).toHaveAttribute(
      'aria-checked',
      'true',
    )
  })

  it.each(['390', '200'])(
    'AC3: %s g gross in 3 × deli tub (390 g tare) is not saved and says the net weight must be above 0 g',
    async (gross) => {
      const { api, register } = fakeWeighingsApi()
      renderWeighing(api)
      await startDirectWeighing('Spinat', 'Restaurant A')
      await userEvent.click(screen.getByRole('button', { name: 'Flere' }))
      await userEvent.click(screen.getByRole('button', { name: 'Flere' }))

      await typeOnKeypad(gross)
      expect(
        screen.getByText('Netto skal være over 0 g. Tjek vægt, beholder og antal.'),
      ).toBeInTheDocument()

      await saveTo('Restaurant A')

      expect(screen.getByRole('alert')).toHaveTextContent(
        'Vejningen er ikke gemt. Netto skal være over 0 g. Tjek vægt, beholder og antal.',
      )
      expect(register).not.toHaveBeenCalled()
    },
  )

  it('AC5: a weighing without a valid price is saved, and the toast says it is missing a price', async () => {
    const { api, register } = fakeWeighingsApi()
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await typeOnKeypad('2350')
    await saveTo('Gårdbutik')

    expect(register).toHaveBeenCalledTimes(1)
    expect(
      await screen.findByText('2.350 g grønkål til Gårdbutik er gemt, mangler pris'),
    ).toBeInTheDocument()
  })

  it('AC6: a weighing is started without a harvest plan or an order', async () => {
    const { api, register } = fakeWeighingsApi()
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await typeOnKeypad('100')
    await saveTo('Gårdbutik')

    expect(register).toHaveBeenCalledWith(
      expect.not.objectContaining({ orderLineId: expect.anything() }),
    )
    expect(
      await screen.findByText('100 g grønkål til Gårdbutik er gemt, mangler pris'),
    ).toBeInTheDocument()
  })

  it('AC7: the weight is typed on the app’s own numeric keypad, which also clears and deletes', async () => {
    renderWeighing(fakeWeighingsApi().api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    const keypad = screen.getByRole('group', { name: 'Taltastatur' })
    const keys = within(keypad)
      .getAllByRole('button')
      .map((key) => key.textContent || key.getAttribute('aria-label'))
    expect(keys).toEqual(['1', '2', '3', '4', '5', '6', '7', '8', '9', 'Ryd', '0', 'Slet ét tal'])
    // The field is read-only, so the phone's own keyboard never covers the keypad.
    expect(weightField()).toHaveAttribute('aria-readonly', 'true')

    await typeOnKeypad('01250')
    expect(weightField()).toHaveTextContent('1.250')
    await userEvent.click(within(keypad).getByRole('button', { name: 'Slet ét tal' }))
    expect(weightField()).toHaveTextContent('125')
    await userEvent.click(within(keypad).getByRole('button', { name: 'Ryd' }))
    expect(net()).toHaveTextContent('–')
  })

  it('AC7: a physical keyboard types digits, deletes with Backspace and saves with Enter', async () => {
    const { api, register } = fakeWeighingsApi()
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await userEvent.keyboard('8009{Backspace}{Enter}')

    expect(register).toHaveBeenCalledWith(expect.objectContaining({ grossGrams: 800 }))
  })

  it('saving without a weight asks for the gross weight first', async () => {
    const { api, register } = fakeWeighingsApi()
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await saveTo('Gårdbutik')

    expect(screen.getByText('Tast bruttovægten først')).toBeInTheDocument()
    expect(register).not.toHaveBeenCalled()
  })

  it('without a connection the weighing is not saved, and what was typed stays', async () => {
    renderWeighing(fakeWeighingsApi({ failure: 'unavailable' }).api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vejningen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
    )
    expect(weightField()).toHaveTextContent('750')
  })

  it('the sheet asks for the crop and the customer before weighing starts', async () => {
    renderWeighing(fakeWeighingsApi().api)
    await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ny vejning uden bestilling' }))

    await userEvent.click(screen.getByRole('button', { name: 'Start vejning' }))

    expect(screen.getByText('Vælg afgrøden.')).toBeInTheDocument()
    expect(screen.getByText('Vælg kunden.')).toBeInTheDocument()
    expect(screen.queryByRole('group', { name: 'Taltastatur' })).not.toBeInTheDocument()

    await userEvent.keyboard('{Escape}')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('today’s weighings are listed under "Vejet i dag" with crop, customer and net weight', async () => {
    const earlier: Weighing = {
      id: 'earlier',
      cropId: 'kale',
      customerId: 'restaurant-a',
      weighedOn: TODAY,
      containerCount: 0,
      tareGramsEach: 0,
      grossGrams: 2350,
      netGrams: 2350,
      priceStatus: 'MISSING',
      amount: 0,
      createdAt: `${TODAY}T08:00:00Z`,
    }
    const { api } = fakeWeighingsApi({ earlier: [earlier] })
    renderWeighing(api)

    const list = await screen.findByRole('region', { name: 'Vejninger' })
    expect(await within(list).findByText('Vejet i dag')).toBeInTheDocument()
    const row = within(list).getByRole('listitem', { name: 'Grønkål' })
    expect(row).toHaveTextContent('Restaurant A')
    expect(row).toHaveTextContent('2.350 g')
    expect(api.onDay).toHaveBeenCalledWith(TODAY)
  })
})
