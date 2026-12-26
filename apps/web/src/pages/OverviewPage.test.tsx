import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { CropTotals, OverviewApi, OverviewTotals, Totals } from '../overview/overviewApi'
import type { PricesApi } from '../prices/pricesApi'
import type { MissingPriceCrop, Weighing, WeighingsApi } from '../weighing/weighingsApi'

/** Tuesday 15 December 2026 is today. All names and figures are made up. */
const TODAY = '2026-12-15'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function fakeAuthApi(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

function totals(netGrams: number, amount: number, missingPriceGrams = 0, weighings = 1): Totals {
  return {
    weighings,
    netGrams,
    amount,
    missingPriceWeighings: missingPriceGrams > 0 ? 1 : 0,
    missingPriceGrams,
  }
}

function overview(from: string, to: string): OverviewTotals {
  return {
    from,
    to,
    customers: [
      {
        customerId: 'restaurant-a',
        name: 'Restaurant A',
        invoiced: true,
        totals: totals(12_400, 1480),
      },
      {
        customerId: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        totals: totals(9_800, 1120.5, 1_300),
      },
      { customerId: 'farm-shop', name: 'Gårdbutik', invoiced: false, totals: totals(3_100, 45) },
    ],
    total: totals(25_300, 2645.5, 1_300),
  }
}

/**
 * The same period per crop. Each customer's crops add up to its card: Restaurant A 12,4 kg and
 * 1.480,00 kr., Restaurant B 9,8 kg and 1.120,50 kr. with 1,3 kg missing a price, the farm shop
 * 3,1 kg and 45,00 kr. Pastinak has weighings with and without a price, Bladbede only without.
 */
function perCrop(from: string, to: string): CropTotals {
  return {
    from,
    to,
    crops: [
      {
        cropId: 'spinach',
        customers: [
          { customerId: 'restaurant-a', totals: totals(2_400, 280) },
          { customerId: 'restaurant-b', totals: totals(3_000, 300) },
        ],
        total: totals(5_400, 580, 0, 2),
      },
      {
        cropId: 'kale',
        customers: [
          { customerId: 'restaurant-a', totals: totals(10_000, 1200) },
          { customerId: 'restaurant-b', totals: totals(5_000, 800.5) },
        ],
        total: totals(15_000, 2000.5, 0, 2),
      },
      {
        cropId: parsnip.id,
        customers: [
          { customerId: 'restaurant-b', totals: totals(1_300, 20, 800, 2) },
          { customerId: 'farm-shop', totals: totals(3_100, 45) },
        ],
        total: totals(4_400, 65, 800, 3),
      },
      {
        cropId: 'chard',
        customers: [{ customerId: 'restaurant-b', totals: totals(500, 0, 500) }],
        total: totals(500, 0, 500),
      },
    ],
  }
}

function fakeOverviewApi(): OverviewApi {
  return {
    totals: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: overview(from, to),
    })),
    crops: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: perCrop(from, to),
    })),
  }
}

const parsnip: Crop = {
  id: 'parsnip',
  name: 'Pastinak',
  categoryId: 'category',
  containerIds: [],
  archived: false,
}

const kale: Crop = {
  id: 'kale',
  name: 'Grønkål',
  variety: 'Red Russian',
  categoryId: 'cabbages',
  containerIds: [],
  archived: false,
}
const spinach: Crop = {
  id: 'spinach',
  name: 'Spinat',
  categoryId: 'salads',
  containerIds: [],
  archived: false,
}
const chard: Crop = {
  id: 'chard',
  name: 'Bladbede',
  categoryId: 'salads',
  containerIds: [],
  archived: true,
}

function fakeCropsApi(): CropsApi {
  return {
    listCrops: vi.fn(async () => ({
      ok: true as const,
      value: [parsnip, kale, spinach, chard],
    })),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ({
      ok: true as const,
      value: [
        { id: 'cabbages', name: 'Kål' },
        { id: 'category', name: 'Rodfrugter' },
        { id: 'salads', name: 'Salat' },
      ],
    })),
    createCategory: vi.fn(),
    renameCategory: vi.fn(),
    listPlantFamilies: vi.fn(),
    createPlantFamily: vi.fn(),
    renamePlantFamily: vi.fn(),
  }
}

const customersApi: CustomersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      {
        id: 'restaurant-a',
        name: 'Restaurant A',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'KOBBER' as const,
      },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

function fakePricesApi(): PricesApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, value: [] })),
    create: vi.fn(),
    startPeriod: vi.fn(),
    changePrice: vi.fn(),
    remove: vi.fn(),
  }
}

/** Two parsnip weighings missing a price: one this month, one in November. */
const parsnipMissing: MissingPriceCrop = {
  cropId: parsnip.id,
  weighings: [
    { id: 'w-november', customerId: 'restaurant-b', weighedOn: '2026-11-24', netGrams: 1_000 },
    { id: 'w-december', customerId: 'restaurant-b', weighedOn: '2026-12-08', netGrams: 2_400 },
  ],
}

function fakeWeighingsApi(missing: MissingPriceCrop[] = []): WeighingsApi {
  return {
    onDay: vi.fn(async () => ({ ok: true as const, value: [] })),
    register: vi.fn(),
    missingPrices: vi.fn(async () => ({ ok: true as const, value: missing })),
    setFree: vi.fn(async (id: string, free: boolean) => ({
      ok: true as const,
      value: {
        id,
        cropId: parsnip.id,
        customerId: 'restaurant-b',
        weighedOn: '2026-12-08',
        containerCount: 0,
        tareGramsEach: 0,
        grossGrams: 2_400,
        netGrams: 2_400,
        priceStatus: free ? 'FREE' : 'MISSING',
        amount: 0,
        createdAt: '2026-12-08T09:00:00Z',
        registeredAt: '2026-12-08T09:00:00Z',
        cropAndCustomerFixed: false,
      } satisfies Weighing,
    })),
    useValidPrice: vi.fn(),
    correct: vi.fn(),
    remove: vi.fn(),
    restore: vi.fn(),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
  }
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({
    ok: true as const,
    value: { id: 'farm', name: 'Testgården', organicCertNumber: '12345' },
  })),
  changeOrganicCertNumber: vi.fn(),
}

function renderOverview(
  user: CurrentUser = userWith('ADMIN'),
  api: OverviewApi = fakeOverviewApi(),
  weighingsApi: WeighingsApi = fakeWeighingsApi(),
) {
  render(
    <MemoryRouter initialEntries={['/overblik']}>
      <App
        authApi={fakeAuthApi(user)}
        organisationApi={organisationApi}
        overviewApi={api}
        weighingsApi={weighingsApi}
        pricesApi={fakePricesApi()}
        cropsApi={fakeCropsApi()}
        customersApi={customersApi}
        overviewToday={TODAY}
      />
    </MemoryRouter>,
  )
  return { api, weighingsApi }
}

function card(name: string | RegExp) {
  const region = screen.getByRole('region', { name: 'Høstet og solgt i perioden' })
  const label = within(region).getByText(name)
  return label.closest('.hv-kpi') as HTMLElement
}

describe('Overblik (US-OV-01)', () => {
  it("US-MD-07 AC1: each customer's tag has the customer's colour", async () => {
    renderOverview()
    await screen.findByText('1.480,00 kr.')

    expect(card('Restaurant A').querySelector('.hv-cust')).toHaveClass('hv-cust-blaabaer')
    expect(card('Restaurant B').querySelector('.hv-cust')).toHaveClass('hv-cust-kobber')
  })

  it('AC1: shows kg and kr. per customer and in total for the running month', async () => {
    const { api } = renderOverview()

    expect(await screen.findByText('December, til og med 15. dec.')).toBeInTheDocument()
    await screen.findByText('1.480,00 kr.')
    expect(api.totals).toHaveBeenCalledWith('2026-12-01', '2026-12-31')
    expect(within(card('Restaurant A')).getByText('12,4 kg')).toBeInTheDocument()
    expect(within(card('I alt')).getByText('2.645,50 kr.')).toBeInTheDocument()
    expect(card('I alt')).toHaveClass('hv-kpi-primary')
  })

  it('AC1: goes back to March with the arrow and shows that month', async () => {
    const { api } = renderOverview()
    await screen.findByText('1.480,00 kr.')

    for (let month = 12; month > 3; month--) {
      await userEvent.click(screen.getByRole('button', { name: 'Vis forrige måned' }))
    }

    expect(await screen.findByText('Marts')).toBeInTheDocument()
    await waitFor(() => expect(api.totals).toHaveBeenLastCalledWith('2026-03-01', '2026-03-31'))
    expect(screen.getByRole('button', { name: 'Vis næste måned' })).toBeEnabled()
  })

  it('cannot go past the running month', async () => {
    renderOverview()

    expect(await screen.findByRole('button', { name: 'Vis næste måned' })).toBeDisabled()
  })

  it('AC2: a week is shown Monday to Sunday, also across a month end', async () => {
    const { api } = renderOverview()
    await screen.findByText('1.480,00 kr.')

    await userEvent.click(screen.getByRole('button', { name: 'Uge' }))
    expect(await screen.findByText('Uge 51, til og med 15. dec.')).toBeInTheDocument()
    expect(api.totals).toHaveBeenLastCalledWith('2026-12-14', '2026-12-20')

    for (let week = 51; week > 49; week--) {
      await userEvent.click(screen.getByRole('button', { name: 'Vis forrige uge' }))
    }
    expect(await screen.findByText('30. nov. – 6. dec.')).toBeInTheDocument()
    await waitFor(() => expect(api.totals).toHaveBeenLastCalledWith('2026-11-30', '2026-12-06'))
  })

  it('shows the running year', async () => {
    const { api } = renderOverview()
    await screen.findByText('1.480,00 kr.')

    await userEvent.click(screen.getByRole('button', { name: 'År' }))

    expect(await screen.findByText('2026, til og med 15. dec.')).toBeInTheDocument()
    expect(api.totals).toHaveBeenLastCalledWith('2026-01-01', '2026-12-31')
  })

  it('AC3: calculates the totals for exactly the chosen first and last day', async () => {
    const { api } = renderOverview()
    await screen.findByText('1.480,00 kr.')

    await userEvent.click(screen.getByRole('button', { name: 'Periode' }))
    fireEvent.change(screen.getByLabelText('Fra'), { target: { value: '2026-03-10' } })
    fireEvent.change(screen.getByLabelText('Til'), { target: { value: '2026-05-20' } })

    await waitFor(() => expect(api.totals).toHaveBeenLastCalledWith('2026-03-10', '2026-05-20'))
    expect(await screen.findByText('1.480,00 kr.')).toBeInTheDocument()
  })

  it('AC3: rejects «Til» before «Fra» with a field error and asks for nothing', async () => {
    const { api } = renderOverview()
    await screen.findByText('1.480,00 kr.')
    await userEvent.click(screen.getByRole('button', { name: 'Periode' }))
    fireEvent.change(screen.getByLabelText('Fra'), { target: { value: '2026-12-10' } })
    await waitFor(() => expect(api.totals).toHaveBeenLastCalledWith('2026-12-10', '2026-12-15'))
    const calls = vi.mocked(api.totals).mock.calls.length

    fireEvent.change(screen.getByLabelText('Til'), { target: { value: '2026-12-01' } })

    expect(await screen.findByText('Vælg en dato fra 10. dec. eller senere.')).toBeInTheDocument()
    expect(screen.getByLabelText('Til')).toHaveAttribute('aria-invalid', 'true')
    expect(screen.queryByText('1.480,00 kr.')).not.toBeInTheDocument()
    expect(api.totals).toHaveBeenCalledTimes(calls)
  })

  it('AC4: shows the farm shop after the restaurants, marked as not invoiced', async () => {
    renderOverview()
    await screen.findByText('1.480,00 kr.')

    const region = screen.getByRole('region', { name: 'Høstet og solgt i perioden' })
    const labels = Array.from(region.querySelectorAll('.hv-kpi-label')).map(
      (label) => label.textContent,
    )
    expect(labels).toEqual(['RRestaurant A', 'RRestaurant B', 'GGårdbutik', 'I alt'])
    expect(within(card('Gårdbutik')).getByText('3,1 kg, faktureres ikke')).toBeInTheDocument()
  })

  it('AC7: shows how much is missing a price, and only the period’s weighings in the banner', async () => {
    renderOverview(userWith('ADMIN'), fakeOverviewApi(), fakeWeighingsApi([parsnipMissing]))

    expect(await screen.findByText('1 vejning mangler pris')).toBeInTheDocument()
    expect(
      within(card('Restaurant B')).getByText('9,8 kg, heraf 1,3 kg mangler pris'),
    ).toBeInTheDocument()
  })

  it('AC7: marks a weighing free from Overblik with the price panel and reads the totals again', async () => {
    const { api, weighingsApi } = renderOverview(
      userWith('ADMIN'),
      fakeOverviewApi(),
      fakeWeighingsApi([parsnipMissing]),
    )
    await screen.findByText('1.480,00 kr.')
    const calls = vi.mocked(api.totals).mock.calls.length

    await userEvent.click(await screen.findByRole('button', { name: 'Sæt pris' }))
    const list = await screen.findByRole('dialog', { name: 'Mangler pris' })
    await userEvent.click(within(list).getByRole('button', { name: /^Pastinak,/ }))
    const panel = await screen.findByRole('dialog', { name: 'Pris for Pastinak' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Markér gratis' }))

    // The panel is for the period's oldest weighing, not November's.
    expect(weighingsApi.setFree).toHaveBeenCalledWith('w-december', true)
    expect(await screen.findByText('Pastinak er markeret gratis')).toBeInTheDocument()
    await waitFor(() => expect(api.totals).toHaveBeenCalledTimes(calls + 1))
  })

  it('AC6: a gardener without ADMIN neither sees the tab nor gets the page', async () => {
    const { api } = renderOverview(userWith('GARDENER'))

    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('link', { name: 'Overblik' })).not.toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Overblik' })).not.toBeInTheDocument()
    expect(api.totals).not.toHaveBeenCalled()
  })
})

function cropTable() {
  return screen.findByRole('table')
}

/** The crop names in the table's rows, top to bottom. */
function rowNames(table: HTMLElement) {
  return within(table)
    .getAllByRole('rowheader')
    .map((cell) => cell.textContent)
}

function rowOf(table: HTMLElement, crop: string) {
  return within(table).getByRole('rowheader', { name: crop }).closest('tr') as HTMLElement
}

describe('Overblik per crop (US-OV-02)', () => {
  it('AC1: shows kg and kr. per crop and customer, with the customers as on the cards', async () => {
    const { api } = renderOverview()
    const table = await cropTable()

    expect(api.crops).toHaveBeenCalledWith('2026-12-01', '2026-12-31')
    const headers = within(table)
      .getAllByRole('columnheader')
      .map((header) => header.textContent)
    expect(headers).toEqual([
      'Afgrøde',
      'RRestaurant A',
      'RRestaurant B',
      'GGårdbutik',
      'I alt',
      'Beløb',
    ])
    expect(within(table).getAllByRole('columnheader')[1].querySelector('.hv-cust')).toHaveClass(
      'hv-cust-blaabaer',
    )
    const kaleRow = within(rowOf(table, 'Grønkål, Red Russian')).getAllByRole('cell')
    expect(kaleRow.map((cell) => cell.textContent)).toEqual([
      '10,0 kg1.200,00 kr.',
      '5,0 kg800,50 kr.',
      '–',
      '15,0 kg',
      '2.000,50 kr.',
    ])
  })

  it('AC1: lists the crops by category and follows the chosen period', async () => {
    const { api } = renderOverview()
    const table = await cropTable()

    expect(rowNames(table)).toEqual(['Grønkål, Red Russian', 'Pastinak', 'Bladbede', 'Spinat'])

    await userEvent.click(screen.getByRole('button', { name: 'Uge' }))
    await waitFor(() => expect(api.crops).toHaveBeenLastCalledWith('2026-12-14', '2026-12-20'))
  })

  it('AC1: the crops per customer add up to the cards', async () => {
    renderOverview()
    const table = await cropTable()

    const sums = [0, 1, 2].map((column) =>
      rowNames(table).reduce((sum, name) => {
        const text = within(rowOf(table, name ?? '')).getAllByRole('cell')[column].textContent ?? ''
        const kg = /^([\d.,]+) kg/.exec(text)
        return kg ? sum + Number(kg[1].replace('.', '').replace(',', '.')) : sum
      }, 0),
    )
    expect(sums.map((kg) => kg.toFixed(1))).toEqual(['12.4', '9.8', '3.1'])
  })

  it('AC1: «Mangler pris» counts in kg, and a crop with both shows the amount and the badge', async () => {
    renderOverview()
    const table = await cropTable()

    const parsnipCells = within(rowOf(table, 'Pastinak')).getAllByRole('cell')
    expect(parsnipCells[1].textContent).toBe('1,3 kg20,00 kr.')
    expect(parsnipCells[3].textContent).toBe('4,4 kg')
    expect(parsnipCells[4]).toHaveTextContent('65,00 kr.')
    expect(within(parsnipCells[4]).getByText('Mangler pris')).toBeInTheDocument()

    const chardCells = within(rowOf(table, 'Bladbede')).getAllByRole('cell')
    expect(chardCells[1].textContent).toBe('0,5 kg–')
    expect(chardCells[4].textContent).toBe('Mangler pris')

    const kaleAmount = within(rowOf(table, 'Grønkål, Red Russian')).getAllByRole('cell')[4]
    expect(within(kaleAmount).queryByText('Mangler pris')).not.toBeInTheDocument()
  })

  it('AC2: the category «Kål» shows only cabbages', async () => {
    renderOverview()
    const table = await cropTable()

    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Kategori' }), 'cabbages')

    expect(rowNames(table)).toEqual(['Grønkål, Red Russian'])
  })

  it('AC2: the filter offers the categories from Indstillinger', async () => {
    renderOverview()
    await cropTable()

    const options = within(screen.getByRole('combobox', { name: 'Kategori' }))
      .getAllByRole('option')
      .map((option) => option.textContent)
    expect(options).toEqual(['Alle kategorier', 'Kål (1)', 'Rodfrugter (1)', 'Salat (2)'])
  })

  it('AC3: typing «spin» shows Spinat', async () => {
    renderOverview()
    const table = await cropTable()

    await userEvent.type(screen.getByLabelText('Søg afgrøde'), 'spin')

    expect(rowNames(table)).toEqual(['Spinat'])
  })

  it('AC3: says so when no crop matches the search', async () => {
    renderOverview()
    await cropTable()

    await userEvent.type(screen.getByLabelText('Søg afgrøde'), 'tomat')

    expect(await screen.findByText('Ingen afgrøder passer til søgningen.')).toBeInTheDocument()
  })

  it('says so when nothing was weighed in the period', async () => {
    const api = fakeOverviewApi()
    vi.mocked(api.crops).mockImplementation(async (from, to) => ({
      ok: true as const,
      value: { from, to, crops: [] },
    }))
    renderOverview(userWith('ADMIN'), api)

    expect(await screen.findByText('Ingen vejninger i perioden.')).toBeInTheDocument()
  })

  it('AC4: a gardener without ADMIN never asks for the totals per crop', async () => {
    const { api } = renderOverview(userWith('GARDENER'))

    await screen.findByRole('heading', { level: 1 })
    expect(api.crops).not.toHaveBeenCalled()
  })

  it('AC5: shows the farm’s organic certification number', async () => {
    renderOverview()

    expect(await screen.findByText('Økologinummer 12345')).toBeInTheDocument()
  })
})
