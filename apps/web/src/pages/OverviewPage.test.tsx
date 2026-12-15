import { fireEvent, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OverviewApi, OverviewTotals, Totals } from '../overview/overviewApi'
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

function totals(netGrams: number, amount: number, missingPriceGrams = 0): Totals {
  return {
    weighings: 1,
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

function fakeOverviewApi(): OverviewApi {
  return {
    totals: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: overview(from, to),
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

function fakeCropsApi(): CropsApi {
  return {
    listCrops: vi.fn(async () => ({ ok: true as const, value: [parsnip] })),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ({
      ok: true as const,
      value: [{ id: 'category', name: 'Rodfrugter' }],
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
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        archived: false,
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
      } satisfies Weighing,
    })),
    useValidPrice: vi.fn(),
  }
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
