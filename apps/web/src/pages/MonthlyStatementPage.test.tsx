import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { CustomerTotals, OverviewApi, Totals } from '../overview/overviewApi'
import type { PricesApi } from '../prices/pricesApi'
import type { MonthlyStatement, StatementLine, StatementsApi } from '../statements/statementsApi'
import type { MissingPriceCrop, Weighing, WeighingsApi } from '../weighing/weighingsApi'

/** Tuesday 15 December 2026 is today, so November is the month shown first. Names and figures are made up. */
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

const kale: Crop = {
  id: 'kale',
  name: 'Grønkål',
  variety: 'Red Russian',
  categoryId: 'cabbages',
  containerIds: [],
  archived: false,
}
const sprouts: Crop = {
  id: 'sprouts',
  name: 'Rosenkål',
  categoryId: 'cabbages',
  containerIds: [],
  archived: false,
}
const parsnip: Crop = {
  id: 'parsnip',
  name: 'Pastinak',
  categoryId: 'roots',
  containerIds: [],
  archived: false,
}

function fakeCropsApi(): CropsApi {
  return {
    listCrops: vi.fn(async () => ({ ok: true as const, value: [parsnip, sprouts, kale] })),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ({
      ok: true as const,
      value: [
        { id: 'cabbages', name: 'Kål' },
        { id: 'roots', name: 'Rodfrugter' },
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
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        archived: false,
        tagColour: 'KOBBER' as const,
      },
      {
        id: 'farm-shop',
        name: 'Gårdbutik',
        invoiced: false,
        archived: false,
        tagColour: 'HINDBAER' as const,
      },
      {
        id: 'old-restaurant',
        name: 'Gammel Restaurant',
        invoiced: true,
        archived: true,
        tagColour: 'FJORD' as const,
      },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

const NONE: Totals = {
  weighings: 0,
  netGrams: 0,
  amount: 0,
  missingPriceWeighings: 0,
  missingPriceGrams: 0,
}

function line(customerId: string, name: string, invoiced = true): CustomerTotals {
  return { customerId, name, invoiced, totals: NONE }
}

/**
 * The customers of Overblik for the month (US-OV-01): the invoiced first, then the farm shop. The
 * archived restaurant only has weighings in November.
 */
function fakeOverviewApi(): OverviewApi {
  return {
    totals: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: {
        from,
        to,
        customers: [
          ...(from === '2026-11-01' ? [line('old-restaurant', 'Gammel Restaurant')] : []),
          line('restaurant-a', 'Restaurant A'),
          line('restaurant-b', 'Restaurant B'),
          line('farm-shop', 'Gårdbutik', false),
        ],
        total: NONE,
      },
    })),
    crops: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: { from, to, crops: [] },
    })),
  }
}

function statementLine(
  cropId: string,
  pricePerKg: number | undefined,
  netGrams: number,
  amount: number,
  priceStatus: StatementLine['priceStatus'] = 'PRICED',
): StatementLine {
  return { cropId, priceStatus, pricePerKg, weighings: 1, netGrams, amount }
}

/**
 * Restaurant B's month: Rosenkål at two prices, Grønkål rounded per weighing, Pastinak marked free
 * and missing a price. The lines add up to the total: 1.280,00 + 840,00 + 12,48 = 2.132,48 kr.
 */
const restaurantBLines: StatementLine[] = [
  statementLine('sprouts', 200, 4_200, 840),
  statementLine('parsnip', undefined, 2_400, 0, 'MISSING'),
  statementLine('kale', 12.5, 999, 12.48),
  statementLine('sprouts', 160, 8_000, 1280),
  statementLine('parsnip', undefined, 700, 0, 'FREE'),
]

function fakeStatementsApi(lines: StatementLine[] = restaurantBLines): StatementsApi {
  return {
    statement: vi.fn(async (customerId: string, month: string) => {
      const [year, monthNumber] = month.split('-').map(Number)
      const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
      const value: MonthlyStatement = {
        customerId,
        customerName: customerId === 'restaurant-a' ? 'Restaurant A' : 'Restaurant B',
        month,
        from: `${month}-01`,
        to: `${month}-${last}`,
        organisationName: 'Testgården',
        organicCertNumber: '12345',
        lines: customerId === 'restaurant-b' ? lines : [],
        total:
          customerId === 'restaurant-b'
            ? {
                weighings: lines.length,
                netGrams: lines.reduce((sum, each) => sum + each.netGrams, 0),
                amount: lines.reduce((sum, each) => sum + Number(each.amount), 0),
                missingPriceWeighings: 1,
                missingPriceGrams: 2_400,
              }
            : {
                weighings: 0,
                netGrams: 0,
                amount: 0,
                missingPriceWeighings: 0,
                missingPriceGrams: 0,
              },
      }
      return { ok: true as const, value }
    }),
  }
}

function fakePricesApi(): PricesApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, value: [] })),
    create: vi.fn(),
    changePrice: vi.fn(),
    remove: vi.fn(),
  }
}

/**
 * Pastinak missing a price: Restaurant B in November, Restaurant A in November, and Restaurant B
 * in December. Only the first belongs on Restaurant B's November statement.
 */
const parsnipMissing: MissingPriceCrop = {
  cropId: parsnip.id,
  weighings: [
    { id: 'w-b-november', customerId: 'restaurant-b', weighedOn: '2026-11-24', netGrams: 2_400 },
    { id: 'w-a-november', customerId: 'restaurant-a', weighedOn: '2026-11-25', netGrams: 1_000 },
    { id: 'w-b-december', customerId: 'restaurant-b', weighedOn: '2026-12-08', netGrams: 500 },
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
        weighedOn: '2026-11-24',
        containerCount: 0,
        tareGramsEach: 0,
        grossGrams: 2_400,
        netGrams: 2_400,
        priceStatus: free ? 'FREE' : 'MISSING',
        amount: 0,
        createdAt: '2026-11-24T09:00:00Z',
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

function renderStatement({
  user = userWith('ADMIN'),
  api = fakeStatementsApi(),
  weighingsApi = fakeWeighingsApi(),
  path = '/overblik/maanedsopgoerelse',
}: {
  user?: CurrentUser
  api?: StatementsApi
  weighingsApi?: WeighingsApi
  path?: string
} = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App
        authApi={fakeAuthApi(user)}
        organisationApi={organisationApi}
        overviewApi={fakeOverviewApi()}
        statementsApi={api}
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

async function chooseRestaurantB() {
  await userEvent.click(await screen.findByRole('radio', { name: /Restaurant B/ }))
  return screen.findByRole('table')
}

/** The table's rows as text, top to bottom, the total last. */
function rowTexts(table: HTMLElement) {
  return within(table)
    .getAllByRole('row')
    .slice(1)
    .map((row) =>
      within(row)
        .getAllByRole('cell')
        .map((cell) => cell.textContent)
        .join(' | '),
    )
}

describe('Månedsopgørelse (US-MO-01)', () => {
  it('opens last month for the first active invoiced customer, not an archived one', async () => {
    const { api } = renderStatement()

    expect(await screen.findByText('November 2026')).toBeInTheDocument()
    await waitFor(() => expect(api.statement).toHaveBeenCalledWith('restaurant-a', '2026-11'))
    expect(
      await screen.findByRole('heading', { name: 'Restaurant A, november 2026' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Ingen vejninger i måneden')).toBeInTheDocument()
    expect(api.statement).not.toHaveBeenCalledWith('old-restaurant', expect.anything())
  })

  it('AC1: shows one line per crop and price with kg, price per kg and amount, and a total', async () => {
    const { api } = renderStatement()

    const table = await chooseRestaurantB()

    expect(api.statement).toHaveBeenLastCalledWith('restaurant-b', '2026-11')
    expect(screen.getByRole('heading', { name: 'Restaurant B, november 2026' })).toBeInTheDocument()
    expect(screen.getByText('Månedsopgørelse, priser ekskl. moms')).toBeInTheDocument()
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map((cell) => cell.textContent),
    ).toEqual(['Afgrøde', 'Vægt', 'Pris pr. kg', 'Beløb'])
    expect(rowTexts(table).at(-1)).toBe('I alt | 16,3 kg |  | 2.132,48 kr.')
  })

  it('AC1: goes back to March with the arrow and asks for that month', async () => {
    const { api } = renderStatement()
    await screen.findByText('November 2026')

    for (let month = 11; month > 3; month--) {
      await userEvent.click(screen.getByRole('button', { name: 'Vis forrige måned' }))
    }

    expect(await screen.findByText('Marts 2026')).toBeInTheDocument()
    await waitFor(() => expect(api.statement).toHaveBeenLastCalledWith('restaurant-a', '2026-03'))
  })

  it('cannot go past the running month', async () => {
    renderStatement()
    await screen.findByText('November 2026')

    await userEvent.click(screen.getByRole('button', { name: 'Vis næste måned' }))

    expect(await screen.findByText('December 2026')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Vis næste måned' })).toBeDisabled()
  })

  it('AC2: a customer that is not invoiced is greyed out with «Faktureres ikke» and has no statement', async () => {
    const { api } = renderStatement()

    const farmShop = await screen.findByRole('radio', { name: /Gårdbutik/ })

    expect(farmShop).toBeDisabled()
    expect(within(farmShop).getByText('Faktureres ikke')).toBeInTheDocument()
    await userEvent.click(farmShop)
    expect(api.statement).not.toHaveBeenCalledWith('farm-shop', expect.anything())
  })

  it('an archived customer is only in the list in a month with weighings for it (US-OV-01)', async () => {
    renderStatement()

    expect(await screen.findByRole('radio', { name: /Gammel Restaurant/ })).toBeEnabled()
    await userEvent.click(screen.getByRole('button', { name: 'Vis forrige måned' }))

    await screen.findByText('Oktober 2026')
    await waitFor(() =>
      expect(screen.queryByRole('radio', { name: /Gammel Restaurant/ })).not.toBeInTheDocument(),
    )
  })

  it('AC3: a crop with two prices is two lines, the lower price first', async () => {
    renderStatement()

    const table = await chooseRestaurantB()

    expect(rowTexts(table).slice(0, 3)).toEqual([
      'Grønkål, Red Russian | 1,0 kg | 12,50 kr. | 12,48 kr.',
      'Rosenkål | 8,0 kg | 160,00 kr. | 1.280,00 kr.',
      'Rosenkål | 4,2 kg | 200,00 kr. | 840,00 kr.',
    ])
  })

  it('AC4: shows the amounts rounded per weighing as the lines add up to the total', async () => {
    renderStatement()

    const rows = rowTexts(await chooseRestaurantB())

    // 0.999 kg at 12.50 kr. rounded per weighing is 12,48 kr., not 12,49 kr.
    expect(rows[0]).toContain('12,48 kr.')
    expect(rows.at(-1)).toContain('2.132,48 kr.')
  })

  it('weighings marked free are a line with «Gratis» and 0,00 kr.', async () => {
    renderStatement()

    expect(rowTexts(await chooseRestaurantB())).toContain('Pastinak | 0,7 kg | Gratis | 0,00 kr.')
  })

  it('AC5: weighings missing a price are a line with «Mangler pris», and the banner counts only the month and customer', async () => {
    renderStatement({ weighingsApi: fakeWeighingsApi([parsnipMissing]) })

    const table = await chooseRestaurantB()

    expect(rowTexts(table)).toContain('PastinakMangler pris | 2,4 kg | – | –')
    expect(await screen.findByText('1 vejning mangler pris')).toBeInTheDocument()
  })

  it('AC5: marks the weighing free with the price panel and reads the statement again', async () => {
    const { api, weighingsApi } = renderStatement({
      weighingsApi: fakeWeighingsApi([parsnipMissing]),
    })
    await chooseRestaurantB()
    const calls = vi.mocked(api.statement).mock.calls.length

    await userEvent.click(await screen.findByRole('button', { name: 'Sæt pris' }))
    const list = await screen.findByRole('dialog', { name: 'Mangler pris' })
    await userEvent.click(within(list).getByRole('button', { name: /^Pastinak,/ }))
    const panel = await screen.findByRole('dialog', { name: 'Pris for Pastinak' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Markér gratis' }))

    // Restaurant B's November weighing, not Restaurant A's or December's.
    expect(weighingsApi.setFree).toHaveBeenCalledWith('w-b-november', true)
    await waitFor(() => expect(api.statement).toHaveBeenCalledTimes(calls + 1))
  })

  it("AC6: shows the farm's name and organic certification number in the head", async () => {
    renderStatement()

    await chooseRestaurantB()

    const doc = screen.getByRole('region', { name: 'Månedsopgørelse' })
    expect(within(doc).getByText('Testgården')).toBeInTheDocument()
    expect(within(doc).getByText('Økologinummer 12345')).toBeInTheDocument()
  })

  it('is the tab «Månedsopgørelse» next to «Overblik»', async () => {
    renderStatement({ path: '/overblik' })

    const tabs = await screen.findByRole('navigation', { name: 'Overblik' })
    await userEvent.click(within(tabs).getByRole('link', { name: 'Månedsopgørelse' }))

    expect(await screen.findByRole('radio', { name: /Restaurant B/ })).toBeInTheDocument()
    const shownTabs = screen.getByRole('navigation', { name: 'Overblik' })
    expect(within(shownTabs).getByRole('link', { name: 'Månedsopgørelse' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })

  it('AC8: a gardener without ADMIN does not get the page and never asks for a statement', async () => {
    const { api } = renderStatement({ user: userWith('GARDENER') })

    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('radio', { name: /Restaurant B/ })).not.toBeInTheDocument()
    expect(api.statement).not.toHaveBeenCalled()
  })

  it('AC8: a kitchen does not get the page and never asks for a statement', async () => {
    const { api } = renderStatement({ user: userWith('KITCHEN') })

    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('radio', { name: /Restaurant B/ })).not.toBeInTheDocument()
    expect(api.statement).not.toHaveBeenCalled()
  })
})
