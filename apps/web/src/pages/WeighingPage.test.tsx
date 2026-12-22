import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { CustomerPrice, CustomerPricesApi } from '../prices/customerPricesApi'
import type { CropPrice, PricesApi } from '../prices/pricesApi'
import type { UnweighedLinesApi } from '../unweighedlines/unweighedLinesApi'
import type {
  LineFailure,
  LineWeighingInput,
  ToWeighLine,
  TodaysHarvestApi,
} from '../todaysharvest/todaysHarvestApi'
import type {
  Weighing,
  WeighingInput,
  WeighingsApi,
  WeighingChange,
  WeighingCorrection,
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

function authApiFor(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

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
      {
        id: 'restaurant-a',
        name: 'Restaurant A',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'farm-shop',
        name: 'Gårdbutik',
        invoiced: false,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'HINDBAER' as const,
      },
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
      { id: 'half-crate', name: 'Halv kasse', icon: 'LOW_CRATE' as const, tareGrams: 500 },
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
      registeredAt: `${TODAY}T09:00:00Z`,
      cropAndCustomerFixed: false,
    }
    return { ok: true as const, value: weighing }
  })
  const api: WeighingsApi = {
    onDay: vi.fn(async () => ({ ok: true as const, value: options.earlier ?? [] })),
    register,
    missingPrices: vi.fn(async () => ({ ok: true as const, value: [] })),
    setFree: vi.fn(),
    useValidPrice: vi.fn(),
    correct: vi.fn(),
    remove: vi.fn(),
    restore: vi.fn(),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
  }
  return { api, register }
}

const TARE: Record<string, number> = { tub: 130, crate: 900, 'half-crate': 500 }

/** A weighing as the API answers it, priced or missing a price. */
function weighingOf(
  input: { cropId: string; customerId: string } & Omit<LineWeighingInput, 'idempotencyKey'>,
  id: string,
  pricePerKg?: number,
): Weighing {
  const tare = input.containerId ? TARE[input.containerId] : 0
  const netGrams = input.grossGrams - tare * (input.containerCount ?? 0)
  return {
    id,
    cropId: input.cropId,
    customerId: input.customerId,
    weighedOn: TODAY,
    ...(input.containerId ? { containerId: input.containerId } : {}),
    containerCount: input.containerCount ?? 0,
    tareGramsEach: tare,
    grossGrams: input.grossGrams,
    netGrams,
    ...(pricePerKg ? { pricePerKg } : {}),
    priceStatus: pricePerKg ? 'PRICED' : 'MISSING',
    amount: pricePerKg ? (netGrams * pricePerKg) / 1000 : 0,
    createdAt: `${TODAY}T09:41:00Z`,
    registeredAt: `${TODAY}T09:41:00Z`,
    cropAndCustomerFixed: false,
  }
}

/** A harvested line, nothing weighed on it yet. */
function harvested(
  id: string,
  customerId: string,
  cropId: string,
  containerCount: number,
  containerId: string,
  extra: Partial<ToWeighLine> = {},
): ToWeighLine {
  return {
    id,
    customerId,
    cropId,
    deliveryDate: TODAY,
    containerCount,
    containerId,
    state: 'NOT_WEIGHED',
    weighed: { numerator: 0, denominator: 1 },
    closed: false,
    weighings: [],
    ...extra,
  }
}

/** "Halv kasse" counts as ½ "Kasse", as the API converts it (D9). */
function inOrdered(count: number, containerId: string | undefined, ordered: string): number {
  if (containerId === ordered) return count
  if (containerId === 'half-crate' && ordered === 'crate') return count / 2
  return 0
}

/**
 * Answers like the API: a weighing on a line adds what is weighed in the ordered container, and the
 * line is weighed when it reaches the order. Closing a line with weighings weighs it.
 */
function fakeHarvestApi(options: { lines?: ToWeighLine[]; failure?: LineFailure } = {}) {
  const lines = new Map((options.lines ?? []).map((line) => [line.id, line]))
  const weighLine = vi.fn(async (lineId: string, input: LineWeighingInput) => {
    if (options.failure) return { ok: false as const, reason: options.failure }
    const line = lines.get(lineId) as ToWeighLine
    const weighing = weighingOf(
      { ...input, cropId: line.cropId, customerId: line.customerId },
      `line-weighing-${weighLine.mock.calls.length}`,
    )
    const weighed =
      line.weighed.numerator / line.weighed.denominator +
      inOrdered(input.containerCount ?? 0, input.containerId, line.containerId)
    const after: ToWeighLine = {
      ...line,
      state: weighed >= line.containerCount ? 'WEIGHED' : 'PARTLY_WEIGHED',
      weighed: { numerator: weighed * 2, denominator: 2 },
      weighings: [
        ...line.weighings,
        {
          id: weighing.id,
          ...(input.containerId ? { containerId: input.containerId } : {}),
          containerCount: input.containerCount ?? 0,
          netGrams: weighing.netGrams,
          createdAt: weighing.createdAt,
          registeredAt: weighing.registeredAt,
        },
      ],
    }
    lines.set(lineId, after)
    return { ok: true as const, value: { weighing, line: after } }
  })
  const setClosed = vi.fn(async (lineId: string, closed: boolean) => {
    if (options.failure) return { ok: false as const, reason: options.failure }
    const line = lines.get(lineId) as ToWeighLine
    const after: ToWeighLine = {
      ...line,
      closed,
      state: closed ? 'WEIGHED' : 'PARTLY_WEIGHED',
    }
    lines.set(lineId, after)
    return { ok: true as const, value: after }
  })
  const toWeigh = vi.fn(async () => ({
    ok: true as const,
    value: [...lines.values()].filter((line) => line.state !== 'WEIGHED'),
  }))
  const api: TodaysHarvestApi = {
    onDay: vi.fn(async (day: string) => ({ ok: true as const, value: { day, lines: [] } })),
    setHarvested: vi.fn(),
    toWeigh,
    weighLine,
    setClosed,
  }
  return { api, weighLine, setClosed, toWeigh }
}

/** No lines without a weighing today (US-MO-04): those are tested in WeighingUnweighedLine.test. */
const unweighedLinesApi: UnweighedLinesApi = {
  registeredOn: vi.fn(async () => ({ ok: true as const, value: [] })),
  register: vi.fn(),
  change: vi.fn(),
  remove: vi.fn(),
}

/** Only reads the prices for every customer, as a gardener does. */
function pricesApiWith(prices: CropPrice[] | 'unavailable'): PricesApi {
  return {
    list: vi.fn(async () =>
      prices === 'unavailable'
        ? { ok: false as const, reason: prices }
        : { ok: true as const, value: prices },
    ),
    create: vi.fn(),
    startPeriod: vi.fn(),
    changePrice: vi.fn(),
    remove: vi.fn(),
  }
}

function customerPricesApiWith(prices: CustomerPrice[]): CustomerPricesApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, value: prices })),
    create: vi.fn(),
    changePrice: vi.fn(),
    remove: vi.fn(),
  }
}

/** A price for every customer from week 2, 2026. */
function priceOf(cropId: string, extra: Partial<CropPrice> = {}): CropPrice {
  return {
    id: `price-${cropId}`,
    cropId,
    validFrom: '2026-01-05',
    fromYear: 2026,
    fromWeek: 2,
    pricePerKg: 40,
    ...extra,
  }
}

function renderWeighing(
  api: WeighingsApi,
  harvestApi: TodaysHarvestApi = fakeHarvestApi().api,
  options: {
    user?: CurrentUser
    pricesApi?: PricesApi
    customerPricesApi?: CustomerPricesApi
  } = {},
) {
  // A data router as in the app, so leaving Vejning can be stopped (US-VE-04 AC3).
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <App
            authApi={options.user ? authApiFor(options.user) : authApi}
            cropsApi={cropsApi}
            pricesApi={options.pricesApi ?? pricesApiWith([priceOf('spinach'), priceOf('kale')])}
            customerPricesApi={options.customerPricesApi ?? customerPricesApiWith([])}
            customersApi={customersApi}
            containersApi={containersApi}
            organisationApi={organisationApi}
            weighingsApi={api}
            weighingToday={TODAY}
            todaysHarvestApi={harvestApi}
            todaysHarvestToday={TODAY}
            unweighedLinesApi={unweighedLinesApi}
          />
        ),
      },
    ],
    { initialEntries: ['/vejning'] },
  )
  render(<RouterProvider router={router} />)
}

function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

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
  it("US-MD-07 AC1: the line and the save button have the customer's colour", async () => {
    const { api } = fakeWeighingsApi({ pricePerKg: 38 })
    renderWeighing(api)
    await startDirectWeighing('Spinat', 'Restaurant A')

    expect(document.querySelector('.hv-linehead .hv-cust-letter')).toHaveClass('hv-disc-blaabaer')
    expect(document.querySelector('.hv-btn-save .hv-cust')).toHaveClass('hv-cust-blaabaer')
  })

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
      idempotencyKey: expect.any(String),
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
      idempotencyKey: expect.any(String),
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
    await screen.findByText('2.350 g grønkål til Gårdbutik er gemt')
    expect(within(screen.getByRole('status')).getByText('Mangler pris')).toBeInTheDocument()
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
    expect(await screen.findByText('100 g grønkål til Gårdbutik er gemt')).toBeInTheDocument()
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
      registeredAt: `${TODAY}T08:00:00Z`,
      cropAndCustomerFixed: false,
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

/**
 * What happens to each save in turn: no connection before the request, the answer lost after the
 * server saved it, or answered. Like the API, a key the server has seen gives the same weighing.
 */
type Outcome = 'offline' | 'answer-lost' | 'answered'

function flakyWeighingsApi(outcomes: Outcome[], earlier: Weighing[] = []) {
  const { api } = fakeWeighingsApi({ earlier })
  const saved = new Map<string, Weighing>()
  const register = vi.fn(async (input: WeighingInput) => {
    const outcome = outcomes[register.mock.calls.length - 1] ?? 'answered'
    if (outcome === 'offline') return { ok: false as const, reason: 'unavailable' as const }
    const weighing =
      saved.get(input.idempotencyKey) ?? weighingOf(input, `weighing-${saved.size + 1}`)
    saved.set(input.idempotencyKey, weighing)
    if (outcome === 'answer-lost') return { ok: false as const, reason: 'unavailable' as const }
    return { ok: true as const, value: weighing }
  })
  return { api: { ...api, register }, register, saved }
}

function keysSent(save: { mock: { calls: unknown[][] } }, at: number): string[] {
  return save.mock.calls.map((call) => (call[at] as { idempotencyKey: string }).idempotencyKey)
}

describe('never lose an entry on a flaky connection (US-OF-01)', () => {
  it('AC1: without a connection the weighing is not saved, what was typed stays, and a new attempt says still no connection', async () => {
    const { api } = flakyWeighingsApi(['offline', 'offline'])
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Vejningen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
    )
    expect(alert).not.toHaveClass('hv-flash')
    expect(weightField()).toHaveTextContent('750')

    await saveTo('Gårdbutik')

    const again = await screen.findByText('Stadig ingen forbindelse.')
    expect(again.closest('.hv-banner')).toHaveClass('hv-flash')
    expect(weightField()).toHaveTextContent('750')
  })

  it('AC1: on an order line without a connection the weighing is not saved, and what was typed stays', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday(), failure: 'unavailable' })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await listsLoaded()

    await typeOnKeypad('7000')
    await saveTo('Restaurant A')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vejningen er ikke gemt. Der er ingen forbindelse. Det, du har skrevet, står stadig her.',
    )
    expect(weightField()).toHaveTextContent('7.000')
  })

  it('AC2: saving again after a lost answer sends the same key, so the weighing is saved once', async () => {
    const { api, register, saved } = flakyWeighingsApi(['answer-lost', 'answered'])
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')

    await saveTo('Gårdbutik')
    await screen.findByRole('alert')
    await saveTo('Gårdbutik')

    expect(await screen.findByText('750 g grønkål til Gårdbutik er gemt')).toBeInTheDocument()
    const [first, second] = keysSent(register, 0)
    expect(first).toBe(second)
    expect(saved.size).toBe(1)
    expect(within(weighedTodayList()).getAllByRole('listitem', { name: 'Grønkål' })).toHaveLength(1)
  })

  it('AC2: on an order line, saving again after a lost answer sends the same key, so the line is weighed once', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday() })
    const answers = new Map<string, Awaited<ReturnType<TodaysHarvestApi['weighLine']>>>()
    const weighLine = vi.fn(async (lineId: string, input: LineWeighingInput) => {
      const answer = answers.get(input.idempotencyKey) ?? (await harvest.weighLine(lineId, input))
      answers.set(input.idempotencyKey, answer)
      return weighLine.mock.calls.length === 1
        ? { ok: false as const, reason: 'unavailable' as const }
        : answer
    })
    renderWeighing(fakeWeighingsApi().api, { ...harvest.api, weighLine })
    await listsLoaded()
    await typeOnKeypad('7000')

    await saveTo('Restaurant A')
    await screen.findByRole('alert')
    await saveTo('Restaurant A')

    expect(await screen.findByText('4.300 g spinat til Restaurant A er gemt')).toBeInTheDocument()
    const [first, second] = keysSent(weighLine, 1)
    expect(first).toBe(second)
    expect(harvest.weighLine).toHaveBeenCalledTimes(1)
  })

  it('AC2: the next weighing gets a new key', async () => {
    const { api, register } = flakyWeighingsApi([])
    renderWeighing(api)

    for (const grams of ['750', '800']) {
      await startDirectWeighing('Grønkål', 'Gårdbutik')
      await typeOnKeypad(grams)
      await saveTo('Gårdbutik')
      await screen.findByText(`${grams} g grønkål til Gårdbutik er gemt`)
    }

    const [first, second] = keysSent(register, 0)
    expect(first).not.toBe(second)
  })

  it('AC2: a weighing answered again is listed once under "Vejet i dag"', async () => {
    const earlier = weighingOf(
      { cropId: 'kale', customerId: 'farm-shop', grossGrams: 750 },
      'weighing-1',
    )
    const { api } = flakyWeighingsApi(['answered'], [earlier])
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')

    await saveTo('Gårdbutik')

    await screen.findByText('750 g grønkål til Gårdbutik er gemt')
    expect(within(weighedTodayList()).getAllByRole('listitem', { name: 'Grønkål' })).toHaveLength(1)
  })

  it('AC3: the confirmation shows the weighing as the server saved it, also when the figures were changed before saving again', async () => {
    const { api } = flakyWeighingsApi(['answer-lost', 'answered'])
    renderWeighing(api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')
    await saveTo('Gårdbutik')
    await screen.findByRole('alert')

    await typeOnKeypad('0')
    await saveTo('Gårdbutik')

    expect(await screen.findByText('750 g grønkål til Gårdbutik er gemt')).toBeInTheDocument()
  })
})

/** Spinat for Restaurant A as 3 × kasse and grønkål for the farm shop as 2 × kondibøtte, both harvested. */
function harvestedToday() {
  return [
    harvested('a-spinach', 'restaurant-a', 'spinach', 3, 'crate'),
    harvested('shop-kale', 'farm-shop', 'kale', 2, 'tub'),
  ]
}

function notWeighedList() {
  return screen.getByRole('list', { name: 'Ikke vejet' })
}

/** Waits until the page has read today's lines and weighings. */
async function listsLoaded() {
  await screen.findByRole('list', { name: 'Ikke vejet' })
}

function weighedTodayList() {
  return screen.getByRole('list', { name: 'Vejet i dag' })
}

describe('weigh what was harvested today (US-VE-04)', () => {
  it('AC1: the harvested lines are listed per customer, and a line is weighed with its customer and crop filled in', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday() })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await listsLoaded()

    const spinach = within(notWeighedList()).getByRole('listitem', { name: 'Spinat' })
    expect(spinach).toHaveTextContent('Restaurant A')
    expect(spinach).toHaveTextContent('3 × kasse')
    const kale = within(notWeighedList()).getByRole('listitem', { name: 'Grønkål' })
    expect(kale).toHaveTextContent('Gårdbutik')
    expect(kale).toHaveTextContent('2 × kondibøtte')
    expect(harvest.toWeigh).toHaveBeenCalledWith(TODAY)

    // The first line is open on an iPad, with the ordered container first and «Bestilt».
    const line = screen.getByRole('region', { name: 'Spinat' })
    expect(within(line).getByText('Til Restaurant A, bestilt 3 × kasse')).toBeInTheDocument()
    const containers = within(line).getAllByRole('radio')
    expect(containers[0]).toHaveAccessibleName(/Kasse/)
    expect(containers[0]).toHaveTextContent('Bestilt')
    expect(containers[0]).toHaveAttribute('aria-checked', 'true')
    expect(within(line).getByRole('group', { name: 'Antal på vægten' })).toHaveTextContent(
      'Bestilt 3',
    )

    await typeOnKeypad('7000')
    await saveTo('Restaurant A')

    expect(harvest.weighLine).toHaveBeenCalledWith('a-spinach', {
      idempotencyKey: expect.any(String),
      containerId: 'crate',
      containerCount: 3,
      grossGrams: 7000,
    })
    expect(await screen.findByText('4.300 g spinat til Restaurant A er gemt')).toBeInTheDocument()
  })

  it('AC1: the list is filtered on one customer', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)

    await userEvent.click(await screen.findByRole('button', { name: 'Gårdbutik, 1 ikke vejet' }))

    expect(
      within(notWeighedList()).queryByRole('listitem', { name: 'Spinat' }),
    ).not.toBeInTheDocument()
    expect(within(notWeighedList()).getByRole('listitem', { name: 'Grønkål' })).toBeInTheDocument()
    expect(screen.getByRole('region', { name: 'Grønkål' })).toBeInTheDocument()
  })

  it('AC2: 2 of 3 crates weighed keeps the line on the list as partly weighed, and the line stays open with what is left', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday() })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(screen.getByRole('button', { name: 'Færre' }))
    await typeOnKeypad('4000')
    await saveTo('Restaurant A')

    expect(harvest.weighLine).toHaveBeenCalledWith('a-spinach', {
      idempotencyKey: expect.any(String),
      containerId: 'crate',
      containerCount: 2,
      grossGrams: 4000,
    })
    const row = await within(notWeighedList()).findByRole('listitem', { name: 'Spinat' })
    expect(row).toHaveTextContent('Vejet 2 af 3')
    const line = screen.getByRole('region', { name: 'Spinat' })
    expect(within(line).getByText('Vejet tidligere i dag')).toBeInTheDocument()
    expect(within(line).getByText('2 × kasse')).toBeInTheDocument()
    const count = within(line).getByRole('group', { name: 'Antal på vægten' })
    expect(count).toHaveTextContent('Bestilt 3, vejet 2')
    expect(within(count).getByRole('status')).toHaveTextContent('1')
  })

  it('AC2: the last crate weighed as two half crates weighs the line, and it moves to «Vejet i dag» (AC4)', async () => {
    const partly = harvested('a-spinach', 'restaurant-a', 'spinach', 3, 'crate', {
      state: 'PARTLY_WEIGHED',
      weighed: { numerator: 2, denominator: 1 },
    })
    const harvest = fakeHarvestApi({ lines: [partly] })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    const line = await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(within(line).getByRole('radio', { name: /Halv kasse/ }))
    await userEvent.click(within(line).getByRole('button', { name: 'Flere' }))
    await typeOnKeypad('2000')
    await saveTo('Restaurant A')

    expect(harvest.weighLine).toHaveBeenCalledWith('a-spinach', {
      idempotencyKey: expect.any(String),
      containerId: 'half-crate',
      containerCount: 2,
      grossGrams: 2000,
    })
    expect(
      await within(weighedTodayList()).findByRole('listitem', { name: 'Spinat' }),
    ).toHaveTextContent('2 × halv kasse')
    expect(
      within(notWeighedList()).queryByRole('listitem', { name: 'Spinat' }),
    ).not.toBeInTheDocument()
    expect(
      within(notWeighedList()).getByText('Ingen høstede varer venter på vejning.'),
    ).toBeInTheDocument()
  })

  it('AC4: weighed and not weighed are grouped apart and told apart by colour, not only by text', async () => {
    const lines = [
      harvested('a-spinach', 'restaurant-a', 'spinach', 3, 'crate', {
        state: 'PARTLY_WEIGHED',
        weighed: { numerator: 1, denominator: 2 },
      }),
    ]
    const earlier = weighingOf(
      {
        cropId: 'kale',
        customerId: 'farm-shop',
        containerId: 'tub',
        containerCount: 2,
        grossGrams: 2600,
      },
      'earlier',
    )
    renderWeighing(fakeWeighingsApi({ earlier: [earlier] }).api, fakeHarvestApi({ lines }).api)
    await listsLoaded()

    const partly = within(notWeighedList()).getByRole('listitem', { name: 'Spinat' })
    const badge = within(partly).getByText('Vejet ½ af 3')
    expect(badge.closest('.hv-badge')).toHaveClass('hv-badge-warn')

    const done = weighedTodayList()
    const heading = within(done).getByText('Vejet i dag').closest('.hv-list-group')
    expect(heading).toHaveClass('app-list-group-done')
    expect(heading?.querySelector('svg')).not.toBeNull()
    const row = within(done).getByRole('listitem', { name: 'Grønkål' })
    expect(row).toHaveTextContent('10.41')
    expect(row).toHaveTextContent('2 × kondibøtte')
    expect(row).toHaveTextContent('2.340 g')
  })

  it('a partly weighed line is closed with «Afslut linjen», and «Fortryd» opens it again', async () => {
    const partly = harvested('a-spinach', 'restaurant-a', 'spinach', 3, 'crate', {
      state: 'PARTLY_WEIGHED',
      weighed: { numerator: 2, denominator: 1 },
      weighings: [
        {
          id: 'w1',
          containerId: 'crate',
          containerCount: 2,
          netGrams: 2200,
          createdAt: `${TODAY}T07:42:00Z`,
          registeredAt: `${TODAY}T07:42:00Z`,
        },
      ],
    })
    const harvest = fakeHarvestApi({ lines: [partly] })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    const line = await screen.findByRole('region', { name: 'Spinat' })
    expect(within(line).getByText('08.42')).toBeInTheDocument()

    await userEvent.click(within(line).getByRole('button', { name: 'Afslut linjen' }))

    expect(harvest.setClosed).toHaveBeenCalledWith('a-spinach', true)
    expect(
      await screen.findByText('Linjen med spinat til Restaurant A er afsluttet'),
    ).toBeInTheDocument()
    expect(
      within(notWeighedList()).queryByRole('listitem', { name: 'Spinat' }),
    ).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Fortryd' }))

    expect(harvest.setClosed).toHaveBeenLastCalledWith('a-spinach', false)
    expect(
      await within(notWeighedList()).findByRole('listitem', { name: 'Spinat' }),
    ).toHaveTextContent('Vejet 2 af 3')
  })

  it('a line with nothing weighed has no «Afslut linjen»', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)

    const line = await screen.findByRole('region', { name: 'Spinat' })
    expect(within(line).queryByRole('button', { name: 'Afslut linjen' })).not.toBeInTheDocument()
  })

  it('a line the kitchen has cancelled is read again and the message says so', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday(), failure: 'not-found' })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await screen.findByRole('region', { name: 'Spinat' })

    await typeOnKeypad('5000')
    await saveTo('Restaurant A')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vejningen er ikke gemt. Køkkenet har annulleret bestillingen, så den er fjernet fra listen.',
    )
    expect(harvest.toWeigh).toHaveBeenCalledTimes(2)
  })

  it('on a phone a line opens as a sheet, which closes when the weighing is saved', async () => {
    onPhone()
    const harvest = fakeHarvestApi({ lines: harvestedToday() })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await listsLoaded()

    await userEvent.click(within(notWeighedList()).getByRole('button', { name: /Grønkål/ }))
    const sheet = screen.getByRole('dialog', { name: /Grønkål/ })
    expect(within(sheet).getByText('Til Gårdbutik, bestilt 2 × kondibøtte')).toBeInTheDocument()

    await typeOnKeypad('1000')
    await saveTo('Gårdbutik')

    expect(harvest.weighLine).toHaveBeenCalledWith('shop-kale', {
      idempotencyKey: expect.any(String),
      containerId: 'tub',
      containerCount: 2,
      grossGrams: 1000,
    })
    expect(await screen.findByText('740 g grønkål til Gårdbutik er gemt')).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('AC3: leaving with harvested lines not weighed shows a warning, and «Vej færdigt» stays', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)
    await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(screen.getByRole('link', { name: 'Dagens høst' }))

    const warning = screen.getByRole('alertdialog', { name: '2 høstede varer er ikke vejet' })
    expect(warning).toHaveTextContent('Spinat, Restaurant A')
    expect(warning).toHaveTextContent('Grønkål, Gårdbutik')
    expect(warning).toHaveTextContent('De bliver på listen, til de er vejet.')
    expect(within(warning).getByRole('button', { name: 'Vej færdigt' })).toHaveFocus()

    await userEvent.click(within(warning).getByRole('button', { name: 'Vej færdigt' }))

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vejning', level: 1 })).toBeInTheDocument()
  })

  it('AC3: «Forlad Vejning» leaves for the page that was chosen', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)
    await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(screen.getByRole('link', { name: 'Dagens høst' }))
    await userEvent.click(screen.getByRole('button', { name: 'Forlad Vejning' }))

    expect(
      await screen.findByRole('heading', { name: 'Dagens høst', level: 1 }),
    ).toBeInTheDocument()
  })

  it('AC3: Esc chooses «Vej færdigt»', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)
    await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(screen.getByRole('link', { name: 'Dagens høst' }))
    await userEvent.keyboard('{Escape}')

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Vejning', level: 1 })).toBeInTheDocument()
  })

  it('AC3: with everything weighed the page is left without a warning', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: [] }).api)
    await screen.findByText('Ingen høstede varer venter på vejning.')

    await userEvent.click(screen.getByRole('link', { name: 'Dagens høst' }))

    expect(
      await screen.findByRole('heading', { name: 'Dagens høst', level: 1 }),
    ).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('AC3: logging out is never stopped by the warning', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api)
    await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(screen.getByRole('button', { name: 'Profil: Test Gardener' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Log ud' }))

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('AC3: a session that ends is never stopped by the warning', async () => {
    const harvest = fakeHarvestApi({ lines: harvestedToday(), failure: 'session-ended' })
    renderWeighing(fakeWeighingsApi().api, harvest.api)
    await screen.findByRole('region', { name: 'Spinat' })

    await typeOnKeypad('5000')
    await saveTo('Restaurant A')

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })
})

describe('weighings missing a price on Vejning (US-VE-03)', () => {
  const headGardener: CurrentUser = { ...gardener, roles: ['GARDENER', 'ADMIN'] }

  const missingPrice: Weighing = {
    id: 'missing',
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
    registeredAt: `${TODAY}T08:00:00Z`,
    cropAndCustomerFixed: false,
  }

  function fakePricesApi(prices: CropPrice[] = []): PricesApi {
    return {
      list: vi.fn(async () => ({ ok: true as const, value: prices })),
      create: vi.fn(async (input) => ({
        ok: true as const,
        value: {
          id: 'new-price',
          cropId: input.cropId,
          validFrom: '2026-12-07',
          fromYear: input.fromYear,
          fromWeek: input.fromWeek,
          pricePerKg: input.pricePerKg,
        },
      })),
      startPeriod: vi.fn(),
      changePrice: vi.fn(),
      remove: vi.fn(),
    }
  }

  async function weighedRow() {
    await listsLoaded()
    return within(weighedTodayList()).getByRole('listitem', { name: 'Grønkål' })
  }

  it('AC5: a gardener without ADMIN sees «Mangler pris» without the price action', async () => {
    const { api } = fakeWeighingsApi({ earlier: [missingPrice] })
    renderWeighing(api)

    const row = await weighedRow()
    expect(row).toHaveTextContent('Mangler pris')
    expect(within(row).queryByRole('button', { name: 'Mangler pris' })).not.toBeInTheDocument()
  })

  it('AC2: an administrator sets the price where the weighing is shown', async () => {
    const { api } = fakeWeighingsApi({ earlier: [missingPrice] })
    const pricesApi = fakePricesApi()
    renderWeighing(api, fakeHarvestApi().api, { user: headGardener, pricesApi })

    const row = await weighedRow()
    await userEvent.click(within(row).getByRole('button', { name: 'Mangler pris' }))
    const panel = await screen.findByRole('dialog', { name: 'Pris for Grønkål' })
    expect(panel).toHaveTextContent('Restaurant A, søn. 13. dec., 2.350 g')
    expect(within(panel).getByRole('group', { name: 'Gælder fra' })).toHaveTextContent('Uge 50')

    await userEvent.type(within(panel).getByLabelText('Pris pr. kg'), '40')
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem pris' }))

    expect(pricesApi.create).toHaveBeenCalledWith({
      cropId: 'kale',
      fromYear: 2026,
      fromWeek: 50,
      pricePerKg: 40,
    })
    expect(
      await screen.findByText('Prisen for grønkål er gemt: 40 kr. pr. kg fra uge 50'),
    ).toBeInTheDocument()
    // Today's weighings are read again, so the badge goes when the weighing has its price.
    expect(api.onDay).toHaveBeenCalledTimes(2)
  })

  it('AC3: an administrator marks the weighing free on a phone', async () => {
    onPhone()
    const { api } = fakeWeighingsApi({ earlier: [missingPrice] })
    api.setFree = vi.fn(async () => ({
      ok: true as const,
      value: { ...missingPrice, priceStatus: 'FREE' as const },
    }))
    renderWeighing(api, fakeHarvestApi().api, { user: headGardener, pricesApi: fakePricesApi() })

    const row = await weighedRow()
    await userEvent.click(within(row).getByRole('button', { name: 'Mangler pris' }))
    const panel = await screen.findByRole('dialog', { name: 'Pris for Grønkål' })
    await userEvent.click(within(panel).getByRole('button', { name: 'Markér gratis' }))

    expect(api.setFree).toHaveBeenCalledWith('missing', true)
    expect(await screen.findByText('Grønkål er markeret gratis')).toBeInTheDocument()
  })

  it('a weighing with a price shows no badge', async () => {
    const { api } = fakeWeighingsApi({
      earlier: [{ ...missingPrice, priceStatus: 'PRICED', pricePerKg: 40, amount: 94 }],
    })
    renderWeighing(api, fakeHarvestApi().api, { user: headGardener, pricesApi: fakePricesApi() })

    expect(await weighedRow()).not.toHaveTextContent('Mangler pris')
  })
})

/** Grønkål for Restaurant A without a container, saved 09.00 by the gardener. */
function savedKale(extra: Partial<Weighing> = {}): Weighing {
  return {
    id: 'saved-kale',
    cropId: 'kale',
    customerId: 'restaurant-a',
    weighedOn: TODAY,
    containerCount: 0,
    tareGramsEach: 0,
    grossGrams: 2350,
    netGrams: 2350,
    pricePerKg: 40,
    priceStatus: 'PRICED',
    amount: 94,
    createdAt: `${TODAY}T08:00:00Z`,
    registeredAt: `${TODAY}T08:00:00Z`,
    cropAndCustomerFixed: false,
    ...extra,
  }
}

/**
 * Answers like the API for one saved weighing: a correction works out the net weight again, a
 * deletion takes it off today's list, and a restore puts it back.
 */
function fakeCorrectionApi(
  options: { saved?: Weighing; history?: WeighingChange[]; failure?: 'forbidden' } = {},
) {
  let current: Weighing | null = options.saved ?? savedKale()
  const correct = vi.fn(async (id: string, input: WeighingCorrection) => {
    if (options.failure) return { ok: false as const, reason: options.failure }
    const tare = input.containerId ? TARE[input.containerId] : 0
    const netGrams = input.grossGrams - tare * (input.containerCount ?? 0)
    current = {
      ...(current as Weighing),
      id,
      cropId: input.cropId,
      customerId: input.customerId,
      ...(input.containerId ? { containerId: input.containerId } : {}),
      containerCount: input.containerCount ?? 0,
      tareGramsEach: tare,
      grossGrams: input.grossGrams,
      netGrams,
    }
    return { ok: true as const, value: current }
  })
  const kept = current
  const remove = vi.fn(async () => {
    current = null
    return { ok: true as const, value: null }
  })
  const restore = vi.fn(async () => {
    current = kept
    return { ok: true as const, value: kept }
  })
  const api: WeighingsApi = {
    onDay: vi.fn(async () => ({ ok: true as const, value: current ? [current] : [] })),
    register: vi.fn(),
    missingPrices: vi.fn(async () => ({ ok: true as const, value: [] })),
    setFree: vi.fn(),
    useValidPrice: vi.fn(),
    correct,
    remove,
    restore,
    history: vi.fn(async () => ({ ok: true as const, value: options.history ?? [] })),
  }
  return { api, correct, remove, restore }
}

async function openWeighed(name: RegExp) {
  await userEvent.click(await screen.findByRole('button', { name }))
}

describe('correct or delete a weighing with history (US-VE-02)', () => {
  it('AC1: a weighing under «Vejet i dag» opens with its values, and «Gem ændring» saves the new crop, container and weight', async () => {
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål til Restaurant A, vejet 09\.00$/i)

    const line = await screen.findByRole('region', { name: 'Grønkål' })
    expect(within(line).getByLabelText('Afgrøde')).toHaveValue('kale')
    expect(within(line).getByRole('radio', { name: 'Restaurant A' })).toBeChecked()
    expect(weightField()).toHaveTextContent('2.350')

    await userEvent.selectOptions(within(line).getByLabelText('Afgrøde'), 'Spinat')
    await userEvent.click(within(line).getByRole('radio', { name: /Kondibøtte/ }))
    await userEvent.click(screen.getByRole('button', { name: 'Ryd' }))
    await typeOnKeypad('1390')
    expect(net()).toHaveTextContent('1.260 g')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    expect(fake.correct).toHaveBeenCalledWith('saved-kale', {
      cropId: 'spinach',
      customerId: 'restaurant-a',
      containerId: 'tub',
      containerCount: 1,
      grossGrams: 1390,
    })
    expect(
      await screen.findByText('Ændringen af spinat til Restaurant A er gemt'),
    ).toBeInTheDocument()
    expect(within(weighedTodayList()).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent(
      '1.260 g',
    )
  })

  it('AC1: the crop and the customer of a weighing on an order line are shown, not chosen', async () => {
    const fake = fakeCorrectionApi({ saved: savedKale({ cropAndCustomerFixed: true }) })
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)

    const line = await screen.findByRole('region', { name: 'Grønkål' })
    expect(within(line).queryByLabelText('Afgrøde')).not.toBeInTheDocument()
    expect(within(line).queryByRole('radio', { name: 'Gårdbutik' })).not.toBeInTheDocument()
    expect(within(line).getByText(/Til Restaurant A, vejet 09\.00/)).toBeInTheDocument()
  })

  it('AC3: the history lists every change in order with who and what', async () => {
    const before = { ...savedKale(), amount: 94 }
    const after = { ...before, grossGrams: 2000, netGrams: 2000, amount: 80 }
    const fake = fakeCorrectionApi({
      history: [
        { kind: 'REGISTER', at: `${TODAY}T08:00:00Z`, byName: 'Test Gardener', after: before },
        {
          kind: 'UPDATE',
          at: `${TODAY}T08:10:00Z`,
          byName: 'Test Gardener',
          before,
          after,
        },
        { kind: 'DELETE', at: `${TODAY}T08:20:00Z`, byName: 'Test Admin' },
        { kind: 'RESTORE', at: `${TODAY}T08:21:00Z`, byName: 'Test Admin' },
      ],
    })
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)

    const history = await screen.findByRole('group', { name: 'Historik' })
    const rows = [...history.querySelectorAll('.hv-history-row')].map((row) => row.textContent)
    expect(rows).toEqual([
      '09.00Vejet af Test Gardener: Ingen beholder, 2.350 g',
      '09.10Ændret af Test Gardener: 2.350 g → 2.000 g',
      '09.20Slettet af Test Admin',
      '09.21Gendannet af Test Admin',
    ])
    expect(fake.api.history).toHaveBeenCalledWith('saved-kale')
  })

  it('AC2: «Slet vejning» asks first, and the deleted weighing leaves «Vejet i dag»', async () => {
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)

    await userEvent.click(await screen.findByRole('button', { name: 'Slet vejning' }))
    const sheet = screen.getByRole('dialog', { name: 'Slet vejning?' })
    expect(sheet).toHaveTextContent(
      'Vejningen af 2.350 g grønkål til Restaurant A slettes. Du kan fortryde lige efter, og den gemmes som slettet.',
    )
    await userEvent.click(within(sheet).getByRole('button', { name: 'Slet vejning' }))

    expect(fake.remove).toHaveBeenCalledWith('saved-kale')
    expect(
      await screen.findByText('2.350 g grønkål til Restaurant A er slettet'),
    ).toBeInTheDocument()
    expect(
      within(weighedTodayList()).queryByRole('listitem', { name: 'Grønkål' }),
    ).not.toBeInTheDocument()
  })

  it('«Behold vejningen» deletes nothing', async () => {
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)

    await userEvent.click(await screen.findByRole('button', { name: 'Slet vejning' }))
    await userEvent.click(screen.getByRole('button', { name: 'Behold vejningen' }))

    expect(fake.remove).not.toHaveBeenCalled()
    expect(screen.queryByRole('dialog', { name: 'Slet vejning?' })).not.toBeInTheDocument()
  })

  it('AC4: «Fortryd» right after a deletion restores the weighing', async () => {
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)
    await userEvent.click(await screen.findByRole('button', { name: 'Slet vejning' }))
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Slet vejning?' })).getByRole('button', {
        name: 'Slet vejning',
      }),
    )
    await screen.findByText('2.350 g grønkål til Restaurant A er slettet')

    await userEvent.click(screen.getByRole('button', { name: 'Fortryd' }))

    expect(fake.restore).toHaveBeenCalledWith('saved-kale')
    expect(
      await screen.findByText('2.350 g grønkål til Restaurant A er gendannet'),
    ).toBeInTheDocument()
    expect(
      await within(weighedTodayList()).findByRole('listitem', { name: 'Grønkål' }),
    ).toBeInTheDocument()
  })

  it('a weighing on a partly weighed line is deleted from «Vejet tidligere i dag», and the line is read again', async () => {
    const partly = harvested('a-spinach', 'restaurant-a', 'spinach', 3, 'crate', {
      state: 'PARTLY_WEIGHED',
      weighed: { numerator: 2, denominator: 1 },
      weighings: [
        {
          id: 'w1',
          containerId: 'crate',
          containerCount: 2,
          netGrams: 2200,
          createdAt: `${TODAY}T07:42:00Z`,
          registeredAt: `${TODAY}T07:42:00Z`,
        },
      ],
    })
    const harvest = fakeHarvestApi({ lines: [partly] })
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api, harvest.api)
    const line = await screen.findByRole('region', { name: 'Spinat' })

    await userEvent.click(within(line).getByRole('button', { name: 'Slet vejningen kl. 08.42' }))
    const sheet = screen.getByRole('dialog', { name: 'Slet vejning?' })
    expect(sheet).toHaveTextContent('Vejningen af 2.200 g spinat til Restaurant A slettes.')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Slet vejning' }))

    expect(fake.remove).toHaveBeenCalledWith('w1')
    expect(
      await screen.findByText('2.200 g spinat til Restaurant A er slettet'),
    ).toBeInTheDocument()
    expect(harvest.toWeigh).toHaveBeenCalledTimes(2)
  })

  it('a correction the API refuses says why, and the typed values stay', async () => {
    const fake = fakeCorrectionApi({ failure: 'forbidden' })
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)
    await screen.findByRole('region', { name: 'Grønkål' })

    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ændringen er ikke gemt. En gartner kan kun rette vejninger fra i dag og i går.',
    )
    expect(weightField()).toHaveTextContent('2.350')
  })

  it('on a phone the weighing opens as a sheet with «Gem ændring» and «Slet vejning»', async () => {
    onPhone()
    const fake = fakeCorrectionApi()
    renderWeighing(fake.api)
    await openWeighed(/^Ret grønkål/i)

    const sheet = await screen.findByRole('dialog', { name: /Grønkål/ })
    expect(within(sheet).getByRole('button', { name: 'Gem ændring' })).toBeInTheDocument()
    expect(within(sheet).getByRole('button', { name: 'Slet vejning' })).toBeInTheDocument()
  })
})

/** Holds an answer back until the test lets it go, like a slow server. */
function slowAnswer<T>() {
  let answer: (value: T) => void = () => {}
  const waiting = new Promise<T>((resolve) => {
    answer = resolve
  })
  return { waiting, answer: (value: T) => act(async () => answer(value)) }
}

type Registered = Awaited<ReturnType<WeighingsApi['register']>>
type Corrected = Awaited<ReturnType<WeighingsApi['correct']>>

const offline = { ok: false as const, reason: 'unavailable' as const }

describe('saving in Vejning shows at once (#162)', () => {
  it('the button says it is saving, and another tap or Enter sends nothing', async () => {
    const slow = slowAnswer<Registered>()
    const register = vi.fn(() => slow.waiting)
    renderWeighing({ ...fakeWeighingsApi().api, register })
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    const button = screen.getByRole('button', { name: 'Gemmer …' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(button).toHaveAttribute('aria-busy', 'true')
    await userEvent.click(button)
    await userEvent.keyboard('{Enter}')
    expect(register).toHaveBeenCalledTimes(1)

    await slow.answer(offline)
    expect(screen.getByRole('button', { name: 'Gem vejning til Gårdbutik' })).not.toHaveAttribute(
      'aria-disabled',
    )
    expect(screen.getByRole('alert')).toHaveTextContent('Vejningen er ikke gemt.')
  })

  it('what was typed cannot be changed while it is saved, on the keypad or a keyboard', async () => {
    const slow = slowAnswer<Registered>()
    renderWeighing({ ...fakeWeighingsApi().api, register: vi.fn(() => slow.waiting) })
    await startDirectWeighing('Spinat', 'Gårdbutik')
    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    await typeOnKeypad('9')
    await userEvent.keyboard('9{Backspace}{Backspace}')
    await userEvent.click(screen.getByRole('button', { name: 'Flere' }))
    await userEvent.click(screen.getByRole('radio', { name: /Ingen beholder/ }))

    expect(weightField()).toHaveTextContent('750')
    expect(net()).toHaveTextContent('620 g')
    expect(screen.getByRole('group', { name: 'Taltastatur' }).closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('radio', { name: /Ingen beholder/ }).closest('[inert]')).not.toBeNull()

    await slow.answer(offline)
    await typeOnKeypad('9')
    expect(weightField()).toHaveTextContent('7.509')
  })

  it('another line cannot be opened while one is saved, so the answer never closes it', async () => {
    const slow = slowAnswer<Registered>()
    renderWeighing(
      { ...fakeWeighingsApi().api, register: vi.fn(() => slow.waiting) },
      fakeHarvestApi({ lines: harvestedToday() }).api,
    )
    await listsLoaded()
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')
    expect(notWeighedList().closest('[inert]')).toBeNull()

    await saveTo('Gårdbutik')
    expect(notWeighedList().closest('[inert]')).not.toBeNull()
    expect(screen.getByRole('button', { name: 'Tilføj' }).closest('[inert]')).not.toBeNull()

    await slow.answer(offline)
    expect(notWeighedList().closest('[inert]')).toBeNull()
  })

  it('on a phone the sheet stays open while it is saved, so a failure is always seen', async () => {
    onPhone()
    const slow = slowAnswer<Registered>()
    renderWeighing({ ...fakeWeighingsApi().api, register: vi.fn(() => slow.waiting) })
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    const sheet = screen.getByRole('dialog', { name: /Grønkål/ })
    await userEvent.click(within(sheet).getByRole('button', { name: 'Luk' }))
    await userEvent.keyboard('{Escape}')
    await userEvent.click(sheet.parentElement as HTMLElement)
    expect(sheet).toBeInTheDocument()

    await slow.answer(offline)
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Vejningen er ikke gemt.')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Luk' }))
    expect(sheet).not.toBeInTheDocument()
  })

  it('a correction says it is saving, and after no answer the same values are sent again', async () => {
    const slow = slowAnswer<Corrected>()
    const fake = fakeCorrectionApi()
    const correct = vi.fn((id: string, input: WeighingCorrection) =>
      correct.mock.calls.length === 1 ? slow.waiting : fake.correct(id, input),
    )
    renderWeighing({ ...fake.api, correct })
    await openWeighed(/^Ret grønkål/i)
    await screen.findByRole('region', { name: 'Grønkål' })
    await typeOnKeypad('0')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    await userEvent.click(screen.getByRole('button', { name: 'Gemmer …' }))
    expect(correct).toHaveBeenCalledTimes(1)
    expect(screen.getByRole('button', { name: 'Slet vejning' }).closest('[inert]')).not.toBeNull()

    await slow.answer(offline)
    expect(screen.getByRole('alert')).toHaveTextContent('Ændringen er ikke gemt.')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    expect(await screen.findByText('Ændringen af grønkål til Restaurant A er gemt')).toBeVisible()
    expect(correct.mock.calls[1]).toEqual(correct.mock.calls[0])
  })
})

/** What is said about the line being weighed, over the save button. */
function weightColumn() {
  return screen.getByRole('region', { name: 'Vægt' })
}

describe('a weighing without a price is seen before it is saved (#162, US-VE-01, US-VE-03)', () => {
  const onlySpinach = () => pricesApiWith([priceOf('spinach')])

  it('a harvested line whose crop has no price for the customer shows «Mangler pris», and one with a price does not', async () => {
    renderWeighing(fakeWeighingsApi().api, fakeHarvestApi({ lines: harvestedToday() }).api, {
      pricesApi: onlySpinach(),
    })
    await listsLoaded()
    expect(within(weightColumn()).queryByText('Mangler pris')).not.toBeInTheDocument()

    await userEvent.click(within(notWeighedList()).getByRole('button', { name: /Grønkål/ }))

    expect(await within(weightColumn()).findByText('Mangler pris')).toBeInTheDocument()
  })

  it('a price that has ended, or starts later, is no price on the day', async () => {
    renderWeighing(fakeWeighingsApi().api, undefined, {
      pricesApi: pricesApiWith([
        priceOf('kale', { validTo: '2026-12-12' }),
        priceOf('kale', { id: 'later', validFrom: '2026-12-14' }),
      ]),
    })
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    expect(await within(weightColumn()).findByText('Mangler pris')).toBeInTheDocument()
  })

  it("the customer's own price counts for that customer only", async () => {
    const customerPricesApi = customerPricesApiWith([
      { ...priceOf('kale'), customerId: 'farm-shop' },
    ])
    renderWeighing(fakeWeighingsApi().api, undefined, {
      pricesApi: onlySpinach(),
      customerPricesApi,
    })

    await startDirectWeighing('Grønkål', 'Restaurant A')
    expect(await within(weightColumn()).findByText('Mangler pris')).toBeInTheDocument()

    await startDirectWeighing('Grønkål', 'Gårdbutik')
    expect(within(weightColumn()).queryByText('Mangler pris')).not.toBeInTheDocument()
  })

  it('on a phone it stands in the sheet', async () => {
    onPhone()
    renderWeighing(fakeWeighingsApi().api, undefined, { pricesApi: onlySpinach() })
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    const sheet = screen.getByRole('dialog', { name: /Grønkål/ })
    expect(await within(sheet).findByText('Mangler pris')).toBeInTheDocument()
  })

  it('without the prices nothing is said, because it is not known', async () => {
    const pricesApi = pricesApiWith('unavailable')
    renderWeighing(fakeWeighingsApi().api, undefined, { pricesApi })
    await startDirectWeighing('Grønkål', 'Gårdbutik')

    expect(pricesApi.list).toHaveBeenCalled()
    expect(within(weightColumn()).queryByText('Mangler pris')).not.toBeInTheDocument()
  })

  it('a weighing opened to be corrected shows its own price status, and a new crop the price of that crop', async () => {
    // Saved with a price that has been deleted since: a correction keeps it (BR-04).
    renderWeighing(fakeCorrectionApi().api, undefined, { pricesApi: pricesApiWith([]) })
    await openWeighed(/^Ret grønkål/i)
    const line = await screen.findByRole('region', { name: 'Grønkål' })
    expect(within(weightColumn()).queryByText('Mangler pris')).not.toBeInTheDocument()

    await userEvent.selectOptions(within(line).getByLabelText('Afgrøde'), 'Spinat')

    expect(within(weightColumn()).getByText('Mangler pris')).toBeInTheDocument()
  })

  it('the toast after a correction says it too', async () => {
    const missing = savedKale({ pricePerKg: undefined, priceStatus: 'MISSING', amount: 0 })
    renderWeighing(fakeCorrectionApi({ saved: missing }).api)
    await openWeighed(/^Ret grønkål/i)
    await screen.findByRole('region', { name: 'Grønkål' })
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    await screen.findByText('Ændringen af grønkål til Restaurant A er gemt')
    expect(within(screen.getByRole('status')).getByText('Mangler pris')).toBeInTheDocument()
  })

  it('the toast of a weighing with a price has no «Mangler pris»', async () => {
    renderWeighing(fakeWeighingsApi({ pricePerKg: 38 }).api)
    await startDirectWeighing('Grønkål', 'Gårdbutik')
    await typeOnKeypad('750')
    await saveTo('Gårdbutik')

    await screen.findByText('750 g grønkål til Gårdbutik er gemt')
    expect(screen.getByRole('status')).not.toHaveTextContent('Mangler pris')
  })
})
