import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { DeliveryFeesApi } from '../deliveryfees/deliveryFeesApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { CustomerTotals, OverviewApi, Totals } from '../overview/overviewApi'
import type { PricesApi } from '../prices/pricesApi'
import type { MonthlyStatement, StatementLine, StatementsApi } from '../statements/statementsApi'
import type { UnweighedLine, UnweighedLinesApi } from '../unweighedlines/unweighedLinesApi'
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
        deliveryFeeApplies: false,
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: true,
        tagColour: 'KOBBER' as const,
      },
      {
        id: 'farm-shop',
        name: 'Gårdbutik',
        invoiced: false,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'HINDBAER' as const,
      },
      {
        id: 'old-restaurant',
        name: 'Gammel Restaurant',
        invoiced: true,
        archived: true,
        deliveryFeeApplies: false,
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

/**
 * Restaurant B's delivery days in November: the 4th with the fee set in Vejning, the 11th without.
 * Ticking and unticking changes them like the API.
 */
function fakeDeliveryFees(
  days: Record<string, boolean> = { '2026-11-04': true, '2026-11-11': false },
  amount = 75,
) {
  const feeSet = new Map<string, boolean>(Object.entries(days))
  const api: DeliveryFeesApi = {
    rates: vi.fn(),
    setRate: vi.fn(),
    setOn: vi.fn(),
    change: vi.fn(async (_customerId: string, day: string, set: boolean) => {
      feeSet.set(day, set)
      return { ok: true as const, value: null }
    }),
  }
  return { api, feeSet, amount }
}

type Fees = ReturnType<typeof fakeDeliveryFees>

/**
 * Lines without a weighing, stored like the API: added, changed and removed through the API, and
 * on the customer's statement for the month of their day with their amount in the total.
 */
function fakeUnweighedLines(initial: UnweighedLine[] = []) {
  const lines = new Map(initial.map((line) => [line.id, line]))
  const amountOf = (quantity: number, unitPrice: number) =>
    (quantity * Math.round(unitPrice * 100)) / 100
  const api: UnweighedLinesApi = {
    registeredOn: vi.fn(),
    register: vi.fn(async (input) => {
      const saved: UnweighedLine = {
        id: `line-${lines.size + 1}`,
        customerId: input.customerId,
        lineDate: input.lineDate,
        source: input.source,
        description: input.description,
        quantity: input.quantity,
        unitPrice: input.unitPrice,
        amount: amountOf(input.quantity, input.unitPrice),
      }
      lines.set(saved.id, saved)
      return { ok: true as const, value: saved }
    }),
    change: vi.fn(async (id, input) => {
      const changed = {
        ...(lines.get(id) as UnweighedLine),
        ...input,
        amount: amountOf(input.quantity, input.unitPrice),
      }
      lines.set(id, changed)
      return { ok: true as const, value: changed }
    }),
    remove: vi.fn(async (id: string) => {
      lines.delete(id)
      return { ok: true as const, value: null }
    }),
  }
  return { api, lines }
}

type Others = ReturnType<typeof fakeUnweighedLines>

function unweighedLine(id: string, options: Partial<UnweighedLine> = {}): UnweighedLine {
  return {
    id,
    customerId: 'restaurant-b',
    lineDate: '2026-11-12',
    source: 'VEJNING',
    description: 'Spand med blomster',
    quantity: 3,
    unitPrice: 200,
    amount: 600,
    ...options,
  }
}

function fakeStatementsApi(
  lines: StatementLine[] = restaurantBLines,
  fees: Fees = fakeDeliveryFees({}),
  others: Others = fakeUnweighedLines(),
): StatementsApi {
  return {
    statement: vi.fn(async (customerId: string, month: string) => {
      const [year, monthNumber] = month.split('-').map(Number)
      const last = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate()
      const ownLines = customerId === 'restaurant-b' ? lines : []
      const deliveryDays =
        customerId === 'restaurant-b'
          ? [...fees.feeSet]
              .filter(([day]) => day.startsWith(month))
              .map(([day, feeSet]) => ({ day, feeSet, amount: fees.amount }))
          : []
      const deliveryFeeLines = deliveryDays
        .filter((day) => day.feeSet)
        .map(({ day, amount }) => ({ day, amount }))
      const deliveryFeeAmount = deliveryFeeLines.length * fees.amount
      const unweighedLines = [...others.lines.values()]
        .filter((line) => line.customerId === customerId && line.lineDate.startsWith(month))
        .sort((a, b) => a.lineDate.localeCompare(b.lineDate))
        .map((line) => ({
          id: line.id,
          day: line.lineDate,
          description: line.description,
          quantity: line.quantity,
          unitPrice: line.unitPrice,
          amount: line.amount,
          source: line.source,
        }))
      const unweighedAmount = unweighedLines.reduce((sum, line) => sum + line.amount, 0)
      const value: MonthlyStatement = {
        customerId,
        customerName: customerId === 'restaurant-a' ? 'Restaurant A' : 'Restaurant B',
        month,
        from: `${month}-01`,
        to: `${month}-${last}`,
        organisationName: 'Testgården',
        organicCertNumber: '12345',
        lines: ownLines,
        deliveryFeeLines,
        deliveryDays,
        unweighedLines,
        total: {
          weighings: ownLines.length,
          netGrams: ownLines.reduce((sum, each) => sum + each.netGrams, 0),
          amount:
            ownLines.reduce((sum, each) => sum + Number(each.amount), 0) +
            deliveryFeeAmount +
            unweighedAmount,
          missingPriceWeighings: customerId === 'restaurant-b' ? 1 : 0,
          missingPriceGrams: customerId === 'restaurant-b' ? 2_400 : 0,
          deliveryFees: deliveryFeeLines.length,
          deliveryFeeAmount,
          unweighedLines: unweighedLines.length,
          unweighedAmount,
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
    startPeriod: vi.fn(),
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
        registeredAt: '2026-11-24T09:00:00Z',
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
  deliveryFeesApi = fakeDeliveryFees().api,
  unweighedLinesApi = fakeUnweighedLines().api,
  path = '/overblik/maanedsopgoerelse',
  today = TODAY,
}: {
  user?: CurrentUser
  api?: StatementsApi
  weighingsApi?: WeighingsApi
  deliveryFeesApi?: DeliveryFeesApi
  unweighedLinesApi?: UnweighedLinesApi
  path?: string
  today?: string
} = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App
        authApi={fakeAuthApi(user)}
        organisationApi={organisationApi}
        overviewApi={fakeOverviewApi()}
        statementsApi={api}
        deliveryFeesApi={deliveryFeesApi}
        unweighedLinesApi={unweighedLinesApi}
        weighingsApi={weighingsApi}
        pricesApi={fakePricesApi()}
        cropsApi={fakeCropsApi()}
        customersApi={customersApi}
        overviewToday={today}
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
      // A group heading such as «Levering» is a header cell of its own row.
      [...row.querySelectorAll('th, td')].map((cell) => cell.textContent).join(' | '),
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

describe('Månedsopgørelse with the delivery fee (US-PR-07, US-MO-01 AC7)', () => {
  function renderWithFees(fees = fakeDeliveryFees()) {
    const api = fakeStatementsApi(restaurantBLines, fees)
    renderStatement({ api, deliveryFeesApi: fees.api })
    return { api, fees }
  }

  it('AC3: lists each delivery day under «Leveringsdage», ticked when the fee was set in Vejning', async () => {
    renderWithFees()
    await chooseRestaurantB()

    const days = await screen.findByRole('region', { name: 'Leveringsdage' })
    expect(within(days).getByText(/Gebyret er 75,00 kr\. pr\. levering\./)).toBeInTheDocument()
    const first = within(days).getByRole('checkbox', { name: 'Ons. 4. nov., leveret af gartner' })
    const second = within(days).getByRole('checkbox', { name: 'Ons. 11. nov., leveret af gartner' })
    expect(first).toHaveAttribute('aria-checked', 'true')
    expect(second).toHaveAttribute('aria-checked', 'false')
  })

  it('US-MO-01 AC7: the fee is a line per delivery day under «Levering», and the lines add up to the total', async () => {
    renderWithFees()
    const table = await chooseRestaurantB()

    const rows = rowTexts(table)
    expect(rows).toContain('Levering ons. 4. nov. | – | – | 75,00 kr.')
    expect(within(table).getByRole('columnheader', { name: 'Levering' })).toBeInTheDocument()
    // 1.280,00 + 840,00 + 12,48 for the crops and 75,00 for the delivery.
    expect(rows.at(-1)).toBe('I alt | 16,3 kg |  | 2.207,48 kr.')
  })

  it('AC3: ticking a forgotten day sets the fee and the statement is read again with its line', async () => {
    const { api, fees } = renderWithFees()
    await chooseRestaurantB()
    const days = await screen.findByRole('region', { name: 'Leveringsdage' })

    await userEvent.click(
      within(days).getByRole('checkbox', { name: 'Ons. 11. nov., leveret af gartner' }),
    )

    expect(fees.api.change).toHaveBeenCalledWith('restaurant-b', '2026-11-11', true)
    await waitFor(() =>
      expect(rowTexts(screen.getByRole('table'))).toContain(
        'Levering ons. 11. nov. | – | – | 75,00 kr.',
      ),
    )
    expect(api.statement).toHaveBeenLastCalledWith('restaurant-b', '2026-11')
  })

  it('AC4: unticking a day removes the fee from the statement', async () => {
    const { fees } = renderWithFees()
    await chooseRestaurantB()
    const days = await screen.findByRole('region', { name: 'Leveringsdage' })

    await userEvent.click(
      within(days).getByRole('checkbox', { name: 'Ons. 4. nov., leveret af gartner' }),
    )

    expect(fees.api.change).toHaveBeenCalledWith('restaurant-b', '2026-11-04', false)
    await waitFor(() =>
      expect(screen.queryByRole('columnheader', { name: 'Levering' })).not.toBeInTheDocument(),
    )
  })

  it('AC8: a customer without «Kan få leveringsgebyr» has no delivery days', async () => {
    renderWithFees()
    await screen.findByRole('heading', { name: 'Restaurant A, november 2026' })

    expect(screen.queryByRole('region', { name: 'Leveringsdage' })).not.toBeInTheDocument()
  })

  it('a day before the first amount cannot be ticked', async () => {
    const fees = fakeDeliveryFees({ '2026-11-04': false })
    const api = fakeStatementsApi(restaurantBLines, fees)
    vi.mocked(api.statement).mockImplementation(async (customerId, month) => ({
      ok: true as const,
      value: {
        customerId,
        customerName: 'Restaurant B',
        month,
        from: `${month}-01`,
        to: `${month}-30`,
        organisationName: 'Testgården',
        lines: [],
        deliveryFeeLines: [],
        deliveryDays: [{ day: '2026-11-04', feeSet: false }],
        unweighedLines: [],
        total: {
          weighings: 0,
          netGrams: 0,
          amount: 0,
          missingPriceWeighings: 0,
          missingPriceGrams: 0,
          deliveryFees: 0,
          deliveryFeeAmount: 0,
          unweighedLines: 0,
          unweighedAmount: 0,
        },
      },
    }))
    renderStatement({ api, deliveryFeesApi: fees.api })
    await userEvent.click(await screen.findByRole('radio', { name: /Restaurant B/ }))

    const days = await screen.findByRole('region', { name: 'Leveringsdage' })
    expect(
      within(days).getByRole('checkbox', { name: 'Ons. 4. nov., intet leveringsgebyr' }),
    ).toBeDisabled()
  })
})

describe('Månedsopgørelse: lines without a weighing (US-MO-04)', () => {
  function withOthers(lines: UnweighedLine[]) {
    const others = fakeUnweighedLines(lines)
    const api = fakeStatementsApi(restaurantBLines, fakeDeliveryFees({}), others)
    renderStatement({ api, unweighedLinesApi: others.api })
    return { api, others }
  }

  it('AC1, AC3 and AC6: shows the lines under «Andet» with where they came from, in kr. but not in kg', async () => {
    withOthers([
      unweighedLine('line-1'),
      unweighedLine('line-2', {
        lineDate: '2026-11-02',
        source: 'STATEMENT',
        description: 'Krans',
        quantity: 1,
        unitPrice: 150,
        amount: 150,
      }),
    ])

    const table = await chooseRestaurantB()

    const texts = rowTexts(table)
    const andet = texts.indexOf('Andet')
    expect(andet).toBeGreaterThan(0)
    expect(texts.slice(andet + 1, andet + 3)).toEqual([
      'KransTilføjet på opgørelsen, man. 2. nov. | – | 1 × 150,00 kr. | 150,00 kr.',
      'Spand med blomsterFra Vejning, tor. 12. nov. | – | 3 × 200,00 kr. | 600,00 kr.',
    ])
    // The kg are the crop lines' only, and the kr. include the two lines.
    expect(texts.at(-1)).toBe('I alt | 16,3 kg |  | 2.882,48 kr.')
  })

  it('AC2: the administrator adds a forgotten line with a date in the month, and it is shown like one from Vejning', async () => {
    const { others } = withOthers([])
    await chooseRestaurantB()

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj linje' }))
    const sheet = screen.getByRole('dialog', { name: 'Linje uden vejning' })
    await userEvent.type(within(sheet).getByLabelText('Tekst'), 'Krans')
    await userEvent.clear(within(sheet).getByLabelText('Antal'))
    await userEvent.type(within(sheet).getByLabelText('Antal'), '2')
    await userEvent.type(within(sheet).getByLabelText('Pris pr. stk.'), '75,5')
    await userEvent.selectOptions(within(sheet).getByLabelText('Dato'), 'Man. 2. nov.')
    expect(within(sheet).getByRole('radio', { name: 'Restaurant B' })).toHaveAttribute(
      'aria-checked',
      'true',
    )
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))

    expect(others.api.register).toHaveBeenCalledWith({
      customerId: 'restaurant-b',
      description: 'Krans',
      quantity: 2,
      unitPrice: 75.5,
      lineDate: '2026-11-02',
      source: 'STATEMENT',
      idempotencyKey: expect.any(String),
    })
    expect(await screen.findByRole('status')).toHaveTextContent('Krans er gemt')
    const table = screen.getByRole('table')
    await waitFor(() =>
      expect(rowTexts(table)).toContain(
        'KransTilføjet på opgørelsen, man. 2. nov. | – | 2 × 75,50 kr. | 151,00 kr.',
      ),
    )
  })

  it('AC2: a month without weighings still offers «Tilføj linje»', async () => {
    const others = fakeUnweighedLines()
    const api = fakeStatementsApi([], fakeDeliveryFees({}), others)
    renderStatement({ api, unweighedLinesApi: others.api })
    await userEvent.click(await screen.findByRole('radio', { name: /Restaurant B/ }))

    expect(await screen.findByText('Ingen vejninger i måneden')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Tilføj linje' })).toBeVisible()
  })

  it('AC4: a changed line can only be moved to an invoiced customer', async () => {
    withOthers([unweighedLine('line-1')])
    await chooseRestaurantB()

    await userEvent.click(screen.getByRole('button', { name: /^Ret Spand med blomster/ }))
    const sheet = screen.getByRole('dialog', { name: 'Ret linje uden vejning' })

    const names = within(sheet)
      .getAllByRole('radio')
      .map((radio) => radio.textContent)
    expect(names.some((name) => name?.includes('Gårdbutik'))).toBe(false)
    expect(names.some((name) => name?.includes('Restaurant B'))).toBe(true)
  })

  it('AC5: a changed line is shown changed, and a removed one no longer counts', async () => {
    const { others } = withOthers([unweighedLine('line-1')])
    const table = await chooseRestaurantB()

    await userEvent.click(screen.getByRole('button', { name: /^Ret Spand med blomster/ }))
    let sheet = screen.getByRole('dialog', { name: 'Ret linje uden vejning' })
    await userEvent.clear(within(sheet).getByLabelText('Antal'))
    await userEvent.type(within(sheet).getByLabelText('Antal'), '2')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem ændring' }))

    expect(others.api.change).toHaveBeenCalledWith('line-1', {
      customerId: 'restaurant-b',
      description: 'Spand med blomster',
      quantity: 2,
      unitPrice: 200,
    })
    await waitFor(() => expect(rowTexts(table).at(-1)).toBe('I alt | 16,3 kg |  | 2.532,48 kr.'))

    await userEvent.click(screen.getByRole('button', { name: /^Ret Spand med blomster/ }))
    sheet = screen.getByRole('dialog', { name: 'Ret linje uden vejning' })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Slet linje' }))
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Slet linje?' })).getByRole('button', {
        name: 'Slet linje',
      }),
    )

    expect(others.api.remove).toHaveBeenCalledWith('line-1')
    await waitFor(() => expect(rowTexts(table).at(-1)).toBe('I alt | 16,3 kg |  | 2.132,48 kr.'))
  })
})

/** What is printed: hidden on the screen, so it is not found by role without `hidden`. */
const printout = () => screen.getByTestId('statement-printout')
const printedTables = () => within(printout()).getAllByRole('table', { hidden: true })
const printedRows = (table: HTMLElement) =>
  [...table.querySelectorAll('tbody tr, tfoot tr')].map((row) =>
    [...row.querySelectorAll('th, td')].map((cell) => cell.textContent).join(' | '),
  )

describe('Månedsopgørelse on paper (US-MO-02)', () => {
  afterEach(() => vi.restoreAllMocks())

  /** The API with the statement changed by `change`, e.g. to one without missing prices. */
  function changedApi(
    change: (statement: MonthlyStatement) => Partial<MonthlyStatement>,
    api = fakeStatementsApi(),
  ): StatementsApi {
    return {
      statement: vi.fn(async (customerId: string, month: string) => {
        const result = await api.statement(customerId, month)
        return result.ok
          ? { ok: true as const, value: { ...result.value, ...change(result.value) } }
          : result
      }),
    }
  }

  const priced = (statement: MonthlyStatement): Partial<MonthlyStatement> => ({
    lines: statement.lines.filter((each) => each.priceStatus !== 'MISSING'),
    total: { ...statement.total, missingPriceWeighings: 0, missingPriceGrams: 0 },
  })

  it('AC3: «Udskriv» opens the browser’s print dialog', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderStatement()
    await chooseRestaurantB()

    await userEvent.click(screen.getByRole('button', { name: 'Udskriv' }))

    expect(print).toHaveBeenCalledTimes(1)
  })

  it('AC3: «Udskriv» cannot be tapped when the statement could not be fetched', async () => {
    renderStatement({
      api: {
        statement: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
      },
    })
    await screen.findByText('Der er ingen forbindelse til serveren. Prøv igen.')

    expect(screen.getByRole('button', { name: 'Udskriv' })).toBeDisabled()
    expect(screen.queryByTestId('statement-printout')).not.toBeInTheDocument()
  })

  it('AC3: a final statement has the farm, customer, month and date, and nothing to tap', async () => {
    renderStatement({ api: changedApi(priced) })
    await chooseRestaurantB()

    expect(printout()).toHaveTextContent('Restaurant B, november 2026')
    expect(printout()).toHaveTextContent('Månedsopgørelse, priser ekskl. moms')
    expect(printout()).toHaveTextContent('Lavet 15. dec. 2026')
    expect(printout()).toHaveTextContent('Testgården')
    expect(printout()).toHaveTextContent('Økologinummer 12345')
    expect(printout()).not.toHaveTextContent(/foreløbig/i)
    expect(printout().querySelectorAll('button, a, input, svg')).toHaveLength(0)
  })

  it('AC3: leaves out the organic certification number when the farm has none', async () => {
    renderStatement({ api: changedApi(() => ({ organicCertNumber: undefined })) })
    await chooseRestaurantB()

    expect(printout()).toHaveTextContent('Testgården')
    expect(printout()).not.toHaveTextContent('Økologinummer')
  })

  it('AC3: a statement with a weighing missing its price is provisional and says why', async () => {
    renderStatement()
    await chooseRestaurantB()

    expect(printout()).toHaveTextContent('Foreløbig opgørelse')
    expect(printout()).toHaveTextContent('1 vejning (2,4 kg) mangler pris og er ikke i beløbet.')
    expect(printout()).not.toHaveTextContent('Måneden er ikke slut')
  })

  it('AC3: a month that is not over is provisional', async () => {
    renderStatement({ api: changedApi(priced) })
    await chooseRestaurantB()
    await userEvent.click(screen.getByRole('button', { name: 'Vis næste måned' }))

    await waitFor(() => expect(printout()).toHaveTextContent('Restaurant B, december 2026'))
    expect(printout()).toHaveTextContent('Måneden er ikke slut. Tallene er fra 15. dec. 2026.')
  })

  it('AC2: has the same lines, delivery fee, lines without a weighing and total as the screen', async () => {
    const fees = fakeDeliveryFees()
    const others = fakeUnweighedLines([unweighedLine('flowers')])
    renderStatement({
      api: fakeStatementsApi(restaurantBLines, fees, others),
      deliveryFeesApi: fees.api,
      unweighedLinesApi: others.api,
    })
    const table = await chooseRestaurantB()

    expect(printedTables()).toHaveLength(1)
    // «Tilføj linje» and the badge are the screen's own. The words and figures are the same.
    const onScreen = rowTexts(table)
      .filter((row) => row !== 'Tilføj linje')
      .map((row) =>
        row.replace('Mangler pris', ', mangler pris').replace('I alt', 'I alt ekskl. moms'),
      )
    expect(printedRows(printedTables()[0])).toEqual(onScreen)
    expect(onScreen).toContain('Levering ons. 4. nov. | – | – | 75,00 kr.')
    expect(onScreen.some((row) => row.startsWith('Spand med blomster'))).toBe(true)
  })

  it('AC3: 70 lines are split into pages with a head each, every line once, and the total last', async () => {
    const many = Array.from({ length: 70 }, (_, index) =>
      statementLine('kale', index + 1, 1_000, 10),
    )
    renderStatement({ api: fakeStatementsApi(many) })
    await chooseRestaurantB()

    const tables = printedTables()
    expect(tables.length).toBeGreaterThan(1)
    for (const table of tables) {
      expect(table.querySelector('thead')).toHaveTextContent('AfgrødeVægtPris pr. kgBeløb')
    }
    const rows = tables.flatMap(printedRows)
    expect(rows).toHaveLength(71)
    expect(new Set(rows).size).toBe(71)
    expect(rows.findIndex((row) => row.startsWith('I alt'))).toBe(70)
    expect(printout()).toHaveTextContent(
      `Restaurant B, november 2026, foreløbigSide ${tables.length}`,
    )
    // A page that runs over would make the number of pages wrong, so it is not there.
    expect(printout()).not.toHaveTextContent(/Side \d+ af/)
  })

  it('AC3: a month without weighings says so', async () => {
    renderStatement({ api: fakeStatementsApi([]) })
    await userEvent.click(await screen.findByRole('radio', { name: /Restaurant B/ }))

    await waitFor(() => expect(printout()).toHaveTextContent('Restaurant B, november 2026'))
    expect(printout()).toHaveTextContent('Ingen vejninger i måneden.')
    expect(within(printout()).queryByRole('table', { hidden: true })).not.toBeInTheDocument()
  })

  it('names the PDF after the customer and the month when the statement is final', async () => {
    renderStatement({ api: changedApi(priced) })
    await chooseRestaurantB()

    expect(document.title).toBe('Månedsopgørelse Restaurant B 2026-11')
  })

  it('names the PDF «foreløbig» when the sheet says so, for a missing price and a running month', async () => {
    renderStatement()
    await chooseRestaurantB()
    expect(document.title).toBe('Månedsopgørelse Restaurant B 2026-11 foreløbig')

    await userEvent.click(screen.getByRole('button', { name: 'Vis næste måned' }))
    await waitFor(() =>
      expect(document.title).toBe('Månedsopgørelse Restaurant B 2026-12 foreløbig'),
    )
  })

  it('the PDF’s name follows the chosen customer', async () => {
    renderStatement({ api: changedApi(priced) })
    await waitFor(() => expect(document.title).toBe('Månedsopgørelse Restaurant A 2026-11'))

    await chooseRestaurantB()

    expect(document.title).toBe('Månedsopgørelse Restaurant B 2026-11')
  })

  it('the title is «Høst» again when the page is left', async () => {
    renderStatement()
    await chooseRestaurantB()
    const tabs = screen.getByRole('navigation', { name: 'Overblik' })

    await userEvent.click(within(tabs).getByRole('link', { name: 'Overblik' }))

    await waitFor(() => expect(document.title).toBe('Høst'))
  })
})
