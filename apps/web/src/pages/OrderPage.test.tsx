import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type {
  OrderCrop,
  OrderLine,
  OrderLineInput,
  OrdersApi,
  OrdersFailure,
  OrderWeek,
} from '../orders/ordersApi'

/** Wednesday of week 50 in 2026: Monday and Tuesday are over, Wednesday to Saturday are open. */
const TODAY = '2026-12-09'
const DAYS = ['07', '08', '09', '10', '11', '12'].map((day) => ({
  date: `2026-12-${day}`,
  open: Number(day) >= 9,
}))

const kitchen: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000002',
  name: 'Test Kitchen',
  email: 'kitchen@example.com',
  roles: ['KITCHEN'],
  mustChangePassword: false,
}

const RESTAURANT_A = 'restaurant-a'
const RESTAURANT_B = 'restaurant-b'

function crop(id: string, name: string, categoryId: string, containerIds: string[]): Crop {
  return { id, name, categoryId, containerIds, archived: false }
}

const CROPS = [
  crop('spinach', 'Spinat', 'leaves', ['crate', 'half-crate']),
  crop('kale', 'Grønkål', 'cabbages', ['crate']),
  crop('rocket', 'Rucola', 'leaves', ['crate']),
]

function line(
  id: string,
  customerId: string,
  date: string,
  containerCount: number,
  containerId = 'crate',
  note?: string,
): OrderLine {
  return {
    id,
    customerId,
    deliveryDate: date,
    containerCount,
    containerId,
    ...(note ? { note } : {}),
  }
}

/** The kitchen's price per kg on every order day, or no price at all. */
function pricesAllWeek(pricePerKg?: number): OrderCrop['prices'] {
  return DAYS.map(({ date }) => (pricePerKg === undefined ? { date } : { date, pricePerKg }))
}

function row(overrides: Partial<OrderCrop> & Pick<OrderCrop, 'itemId' | 'cropId'>): OrderCrop {
  return {
    status: 'IN_SEASON',
    planContainerCount: 4,
    planContainerId: 'crate',
    prices: pricesAllWeek(120),
    left: { numerator: 4, denominator: 1 },
    orderable: true,
    lines: [],
    ...overrides,
  }
}

function week(crops: OrderCrop[], overrides: Partial<OrderWeek> = {}): OrderWeek {
  return {
    isoYear: 2026,
    isoWeek: 50,
    closed: false,
    hasPlan: true,
    customerId: RESTAURANT_A,
    days: DAYS,
    crops,
    deliveredSoFar: 374.6,
    ...overrides,
  }
}

/** Week 50 as the board shows it: both kitchens have ordered spinach, and kale is on pause. */
function week50(): OrderWeek {
  return week([
    row({
      itemId: 'spinach-item',
      cropId: 'spinach',
      left: { numerator: 1, denominator: 2 },
      lines: [
        line('a1', RESTAURANT_A, '2026-12-10', 2),
        line('b1', RESTAURANT_B, '2026-12-10', 1),
        line('b2', RESTAURANT_B, '2026-12-10', 1, 'half-crate'),
      ],
    }),
    row({
      itemId: 'kale-item',
      cropId: 'kale',
      status: 'PAUSE',
      orderable: false,
      prices: pricesAllWeek(),
    }),
    row({ itemId: 'rocket-item', cropId: 'rocket', note: 'Små blade i denne uge' }),
  ])
}

/**
 * Keeps the kitchen's lines like the API: a save replaces the kitchen's lines in the cell and
 * answers with the row.
 */
function fakeOrdersApi(initial: OrderWeek = week50()): OrdersApi {
  let current = initial
  return {
    week: vi.fn(async (isoYear: number, isoWeek: number) => ({
      ok: true as const,
      value: isoWeek === 50 ? current : week([], { isoYear, isoWeek, hasPlan: false }),
    })),
    saveCell: vi.fn(async (itemId: string, day: string, lines: OrderLineInput[]) => {
      const found = current.crops.find((candidate) => candidate.itemId === itemId)!
      const kept = found.lines.filter(
        (candidate) => candidate.deliveryDate !== day || candidate.customerId !== RESTAURANT_A,
      )
      const saved = lines.map((input, index) =>
        line(
          input.id ?? `new-${index}`,
          RESTAURANT_A,
          day,
          input.containerCount,
          input.containerId,
          input.note,
        ),
      )
      const all = [...kept, ...saved]
      const changed = { ...found, lines: all, left: leftOf(found.planContainerCount ?? 0, all) }
      current = {
        ...current,
        crops: current.crops.map((candidate) =>
          candidate.itemId === itemId ? changed : candidate,
        ),
      }
      return { ok: true as const, value: changed }
    }),
  }
}

/** What is left of the plan in crates, counting a half crate as ½ (D9), reduced like the API. */
function leftOf(plannedCrates: number, lines: OrderLine[]) {
  const halves = lines.reduce(
    (sum, candidate) =>
      sum + candidate.containerCount * (candidate.containerId === 'crate' ? 2 : 1),
    0,
  )
  const left = plannedCrates * 2 - halves
  return left % 2 === 0
    ? { numerator: left / 2, denominator: 1 }
    : { numerator: left, denominator: 2 }
}

function failingOrdersApi(reason: OrdersFailure): OrdersApi {
  return {
    week: vi.fn(async () => ({ ok: false as const, reason })),
    saveCell: vi.fn(),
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

const cropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({ ok: true as const, value: CROPS })),
  createCrop: vi.fn(),
  changeCrop: vi.fn(),
  archiveCrop: vi.fn(),
  restoreCrop: vi.fn(),
  listCategories: vi.fn(async () => ({
    ok: true as const,
    value: [
      { id: 'leaves', name: 'Bladgrønt' },
      { id: 'cabbages', name: 'Kål' },
    ],
  })),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  listPlantFamilies: vi.fn(),
  createPlantFamily: vi.fn(),
  renamePlantFamily: vi.fn(),
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      { id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 },
      {
        id: 'half-crate',
        name: 'Halv kasse',
        icon: 'LOW_CRATE' as const,
        tareGrams: 600,
        countsAs: { containerId: 'crate', numerator: 1, denominator: 2 },
      },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

const customersApi: CustomersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      {
        id: RESTAURANT_A,
        name: 'Restaurant A',
        archived: false,
        invoiced: true,
        deliveryFeeApplies: false,
        tagColour: 'BLAABAER' as const,
      },
      {
        id: RESTAURANT_B,
        name: 'Restaurant B',
        archived: false,
        invoiced: true,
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

function renderOrders(api: OrdersApi = fakeOrdersApi()) {
  render(
    <MemoryRouter initialEntries={['/koekken']}>
      <App
        authApi={fakeAuthApi(kitchen)}
        cropsApi={cropsApi}
        containersApi={containersApi}
        customersApi={customersApi}
        ordersApi={api}
        orderToday={TODAY}
      />
    </MemoryRouter>,
  )
  return api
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

async function grid() {
  return screen.findByRole('table')
}

function gridRow(name: string) {
  return screen.getByRole('row', { name: new RegExp(`^${name}`) })
}

async function openCell(crop: string, day: RegExp) {
  await grid()
  await userEvent.click(screen.getByRole('button', { name: new RegExp(`^${crop}, ${day.source}`) }))
  return screen.findByRole('dialog')
}

describe('the week grid on an iPad (US-BE-01)', () => {
  it("US-MD-07 AC1: the other kitchen's letter has that customer's colour", async () => {
    renderOrders()
    await grid()

    const cell = screen.getByRole('button', { name: /^Spinat, tor\. 10\. dec\./ })
    const letters = cell.querySelectorAll('.app-order-other .hv-cust')
    expect(letters).toHaveLength(2)
    expect([...letters].every((letter) => letter.classList.contains('hv-cust-kobber'))).toBe(true)
  })

  it('AC1: shows the plan’s crops by category with Monday to Saturday as columns', async () => {
    renderOrders()
    const table = await grid()

    const heads = within(within(table).getAllByRole('rowgroup')[0])
      .getAllByRole('columnheader')
      .map((head) => (head.querySelector('.app-order-day-title') ?? head).textContent)
    expect(heads).toEqual([
      'AfgrødePris pr. kg',
      'Man. 7.',
      'Tir. 8.',
      'Ons. 9.',
      'Tor. 10.',
      'Fre. 11.',
      'Lør. 12.',
    ])
    expect(within(table).getByRole('columnheader', { name: 'Bladgrønt' })).toBeInTheDocument()
    expect(within(table).getByRole('columnheader', { name: 'Kål' })).toBeInTheDocument()
  })

  it('AC1: shows status only when it deviates, the containers and the price per kg', async () => {
    renderOrders()
    await grid()

    expect(gridRow('Spinat')).toHaveTextContent('Kasse, halv kasse')
    expect(gridRow('Spinat')).toHaveTextContent('120 kr. pr. kg')
    expect(gridRow('Spinat')).not.toHaveTextContent('I sæson')
    expect(gridRow('Grønkål')).toHaveTextContent('Pause')
  })

  it('AC10: shows what is left of the plan for both kitchens: "½ af 4 tilbage"', async () => {
    renderOrders()
    await grid()

    expect(gridRow('Spinat')).toHaveTextContent('½ af 4 tilbage')
    expect(gridRow('Rucola')).toHaveTextContent('4 af 4 tilbage')
  })

  it('AC1: shows the kitchen’s own lines and the other kitchen’s with its letter', async () => {
    renderOrders()
    await grid()

    const cell = screen.getByRole('button', { name: /^Spinat, tor\. 10\. dec\./ })
    expect(cell).toHaveAccessibleName(
      'Spinat, tor. 10. dec.: 2 × kasse, Restaurant B 1 × kasse, Restaurant B 1 × halv kasse',
    )
    expect(within(cell).getByText('2 × kasse')).toHaveClass('app-order-own')
    const others = cell.querySelectorAll('.app-order-other')
    expect([...others].map((other) => other.textContent)).toEqual([
      'RRestaurant B1 × kasse',
      'RRestaurant B1 × halv kasse',
    ])
  })

  it('AC9: shows what has been delivered so far and no total price', async () => {
    renderOrders()
    await grid()

    expect(screen.getByText(/Leveret indtil nu/)).toHaveTextContent(
      'Leveret indtil nu: 374,60 kr. ekskl. moms',
    )
    expect(screen.queryByText(/I alt/)).not.toBeInTheDocument()
  })

  it('days before today are locked and cannot be opened (decided on #50)', async () => {
    renderOrders()
    const table = await grid()

    expect(
      within(table).queryByRole('button', { name: /^Spinat, man\. 7\. dec\./ }),
    ).not.toBeInTheDocument()
    expect(within(table).getByRole('button', { name: /^Spinat, ons\. 9\. dec\./ })).toBeEnabled()
  })

  it('a crop on Pause cannot be ordered (decided on #50)', async () => {
    renderOrders()
    await grid()

    expect(screen.queryByRole('button', { name: /^Grønkål, / })).not.toBeInTheDocument()
    expect(gridRow('Grønkål')).not.toHaveTextContent('kr. pr. kg')
  })

  it('shows the gardeners’ note to the kitchens', async () => {
    renderOrders()
    await grid()

    await userEvent.click(screen.getByRole('button', { name: 'Note fra gartnerne om Rucola' }))

    expect(await screen.findByRole('dialog', { name: 'Rucola' })).toHaveTextContent(
      'Små blade i denne uge',
    )
  })

  it('shows the kitchen’s own customer in the header', async () => {
    renderOrders()
    await grid()

    const header = screen
      .getByRole('heading', { level: 1, name: 'Bestilling' })
      .closest<HTMLElement>('.hv-pagehead')!
    expect(within(header).getByText('Restaurant A')).toBeInTheDocument()
  })
})

describe('ordering in the panel (US-BE-01)', () => {
  it('AC2, AC5: orders number × container for a day for the kitchen’s customer', async () => {
    const api = renderOrders()
    const panel = await openCell('Rucola', /fre\. 11\. dec\./)

    expect(panel).toHaveTextContent('Fre. 11. dec., 120 kr. pr. kg')
    await userEvent.click(within(panel).getByRole('button', { name: 'Flere' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til fredag' }))

    expect(api.saveCell).toHaveBeenCalledWith('rocket-item', '2026-12-11', [
      { id: undefined, containerCount: 2, containerId: 'crate', note: undefined },
    ])
    expect(await screen.findByRole('status')).toHaveTextContent('Rucola til fre. 11. dec. er gemt')
    expect(screen.getByRole('button', { name: /^Rucola, fre\. 11\. dec\./ })).toHaveAccessibleName(
      'Rucola, fre. 11. dec.: 2 × kasse',
    )
  })

  it('AC4: only the crop’s containers can be chosen', async () => {
    renderOrders()
    const panel = await openCell('Spinat', /fre\. 11\. dec\./)

    const select = within(panel).getByRole('combobox', { name: 'Beholder' })
    expect(
      within(select)
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Kasse', 'Halv kasse'])
  })

  it('AC11: two lines in one cell are saved together', async () => {
    const api = renderOrders()
    const panel = await openCell('Rucola', /lør\. 12\. dec\./)

    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj beholder' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til lørdag' }))

    expect(api.saveCell).toHaveBeenCalledWith('rocket-item', '2026-12-12', [
      expect.objectContaining({ containerCount: 1, containerId: 'crate' }),
      expect.objectContaining({ containerCount: 1, containerId: 'crate' }),
    ])
  })

  it('AC2: changes an own line by its id and keeps the other kitchen’s lines out', async () => {
    const api = renderOrders()
    const panel = await openCell('Spinat', /tor\. 10\. dec\./)

    expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
    await userEvent.click(within(panel).getByRole('button', { name: 'Færre' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem' }))

    expect(api.saveCell).toHaveBeenCalledWith('spinach-item', '2026-12-10', [
      { id: 'a1', containerCount: 1, containerId: 'crate', note: undefined },
    ])
  })

  it('AC2: cancelling the last own line sends an empty cell', async () => {
    const api = renderOrders()
    const panel = await openCell('Spinat', /tor\. 10\. dec\./)

    await userEvent.click(within(panel).getByRole('button', { name: 'Fjern 2 × kasse' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem' }))

    expect(api.saveCell).toHaveBeenCalledWith('spinach-item', '2026-12-10', [])
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Spinat til tor. 10. dec. er fjernet fra bestillingen',
    )
  })

  it('AC3, AC8: ordering more than the plan warns, asks for a note and is still saved with it', async () => {
    const api = renderOrders()
    const panel = await openCell('Spinat', /fre\. 11\. dec\./)

    await userEvent.click(within(panel).getByRole('button', { name: 'Flere' }))
    expect(within(panel).getByText('1½ over planen')).toBeInTheDocument()
    expect(within(panel).getByText('Over planen. Skriv en note om aftalen.')).toBeInTheDocument()
    await userEvent.click(within(panel).getByRole('button', { name: 'Note' }))
    await userEvent.type(within(panel).getByLabelText('Note til gartnerne'), 'Aftalt i telefonen')
    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til fredag' }))

    expect(api.saveCell).toHaveBeenCalledWith('spinach-item', '2026-12-11', [
      { id: undefined, containerCount: 2, containerId: 'crate', note: 'Aftalt i telefonen' },
    ])
    expect(gridRow('Spinat')).toHaveTextContent('1½ kasse over')
  })

  it('a Pause crop with own lines can only have them cancelled (decided on #50)', async () => {
    const paused = week([
      row({
        itemId: 'kale-item',
        cropId: 'kale',
        status: 'PAUSE',
        orderable: false,
        lines: [line('a1', RESTAURANT_A, '2026-12-10', 2)],
      }),
    ])
    renderOrders(fakeOrdersApi(paused))
    const panel = await openCell('Grønkål', /tor\. 10\. dec\./)

    expect(within(panel).queryByRole('button', { name: 'Flere' })).not.toBeInTheDocument()
    expect(within(panel).queryByRole('button', { name: 'Tilføj beholder' })).not.toBeInTheDocument()
    expect(within(panel).getByRole('button', { name: 'Fjern 2 × kasse' })).toBeInTheDocument()
    expect(panel).toHaveTextContent('I kan stadig fjerne jeres linjer.')
  })

  it('keeps what the kitchen wrote when there is no connection', async () => {
    const api = renderOrders()
    api.saveCell = vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const }))
    const panel = await openCell('Rucola', /fre\. 11\. dec\./)

    await userEvent.click(within(panel).getByRole('button', { name: 'Flere' }))
    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til fredag' }))

    expect(await within(panel).findByText('Bestillingen er ikke gemt.')).toBeInTheDocument()
    expect(within(panel).getByRole('group', { name: 'Antal × kasse' })).toHaveTextContent('2')
    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til fredag' }))
    expect(await within(panel).findByText('Stadig ingen forbindelse.')).toBeInTheDocument()
  })
})

describe('other states of the order page (US-BE-01)', () => {
  it('AC7, AC15: a kitchen not linked to a customer, or linked to an archived one, is told to contact an administrator', async () => {
    renderOrders(failingOrdersApi('forbidden'))

    expect(
      await screen.findByRole('heading', { name: 'Du er ikke knyttet til et køkken' }),
    ).toBeInTheDocument()
    expect(screen.getByText('Kontakt en administrator.')).toBeInTheDocument()
  })

  it('a week without a plan says so and leads back to this week', async () => {
    renderOrders()
    await grid()

    await userEvent.click(screen.getByRole('button', { name: 'Vis uge 51' }))

    expect(
      await screen.findByRole('heading', { name: 'Ingen plan for uge 51 endnu' }),
    ).toBeInTheDocument()
    expect(screen.getByText(/I kan stadig rette bestillingen til uge 50/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Gå til uge 50' }))
    expect(await grid()).toBeInTheDocument()
  })

  it('a closed week shows the lock banner and no cell can be opened (decided on #50)', async () => {
    const closed = week50()
    renderOrders(
      fakeOrdersApi({
        ...closed,
        closed: true,
        days: DAYS.map((day) => ({ ...day, open: false })),
      }),
    )
    const table = await grid()

    expect(screen.getByText('Uge 50 er afsluttet og kan ikke ændres.')).toBeInTheDocument()
    expect(within(table).queryAllByRole('button', { name: /dec\./ })).toHaveLength(0)
  })
})

describe('the order page on a phone (US-BE-01 AC13)', () => {
  it('AC13: shows one day at a time, today first, with every crop on the plan', async () => {
    onPhone()
    renderOrders()

    expect(await screen.findByRole('heading', { name: 'Ons. 9. dec.' })).toBeInTheDocument()
    expect(screen.getByRole('button', { name: /^Ons\. 9\. dec\.,/ })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(screen.queryByRole('table')).not.toBeInTheDocument()
    for (const name of ['Spinat', 'Grønkål', 'Rucola']) {
      expect(screen.getByRole('listitem', { name: new RegExp(name) })).toBeInTheDocument()
    }
  })

  it('AC13: choosing another day shows that day’s lines with "Ret" for own lines', async () => {
    onPhone()
    renderOrders()
    await userEvent.click(await screen.findByRole('button', { name: /^Tor\. 10\. dec\.,/ }))

    const spinach = screen.getByRole('listitem', { name: /Spinat/ })
    expect(spinach).toHaveTextContent('2 × kasse')
    expect(within(spinach).getByRole('button', { name: 'Ret Spinat' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: /Rucola/ })).getByRole('button', {
        name: 'Bestil Rucola',
      }),
    ).toBeInTheDocument()
  })

  it('AC13: orders from the day list in the same panel', async () => {
    onPhone()
    const api = renderOrders()
    await userEvent.click(await screen.findByRole('button', { name: 'Bestil Rucola' }))
    const panel = await screen.findByRole('dialog')

    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til onsdag' }))

    expect(api.saveCell).toHaveBeenCalledWith('rocket-item', '2026-12-09', [
      expect.objectContaining({ containerCount: 1, containerId: 'crate' }),
    ])
  })
})

describe('the kitchen’s own prices on the order page (US-PR-02)', () => {
  /** Spinach changes price on Thursday, rocket has none, and kale has a price with øre. */
  function pricedWeek(): OrderWeek {
    return week([
      row({
        itemId: 'spinach-item',
        cropId: 'spinach',
        prices: DAYS.map(({ date }) => ({ date, pricePerKg: date < '2026-12-10' ? 120 : 130 })),
      }),
      row({ itemId: 'kale-item', cropId: 'kale', prices: pricesAllWeek(12.5) }),
      row({ itemId: 'rocket-item', cropId: 'rocket', prices: pricesAllWeek() }),
    ])
  }

  it('AC1: a crop with the same price all week shows it on its row: "125 kr. pr. kg"', async () => {
    renderOrders(
      fakeOrdersApi(
        week([row({ itemId: 'rocket-item', cropId: 'rocket', prices: pricesAllWeek(125) })]),
      ),
    )
    await grid()

    expect(gridRow('Rucola')).toHaveTextContent('125 kr. pr. kg')
  })

  it('AC1: an amount with øre has two decimals: "12,50 kr. pr. kg"', async () => {
    renderOrders(fakeOrdersApi(pricedWeek()))
    await grid()

    expect(gridRow('Grønkål')).toHaveTextContent('12,50 kr. pr. kg')
  })

  it('AC1: a price that changes during the week is not on the row, and the panel shows the delivery day’s', async () => {
    renderOrders(fakeOrdersApi(pricedWeek()))
    await grid()

    expect(gridRow('Spinat')).not.toHaveTextContent('kr. pr. kg')
    expect(await openCell('Spinat', /ons\. 9\. dec\./)).toHaveTextContent(
      'Ons. 9. dec., 120 kr. pr. kg',
    )
    await userEvent.click(screen.getByRole('button', { name: 'Luk' }))
    expect(await openCell('Spinat', /tor\. 10\. dec\./)).toHaveTextContent(
      'Tor. 10. dec., 130 kr. pr. kg',
    )
  })

  it('a crop without a price shows no price, not "0 kr." and not "Mangler pris"', async () => {
    renderOrders(fakeOrdersApi(pricedWeek()))
    await grid()

    for (const text of ['kr. pr. kg', '0 kr.', 'Mangler pris']) {
      expect(gridRow('Rucola')).not.toHaveTextContent(text)
    }
    const panel = await openCell('Rucola', /fre\. 11\. dec\./)
    expect(within(panel).getByText('Fre. 11. dec.')).toBeInTheDocument()
    expect(panel).not.toHaveTextContent('kr. pr. kg')
    expect(panel).not.toHaveTextContent('Mangler pris')
  })

  it('AC1: on a phone the sheet shows the delivery day’s price and the day list none', async () => {
    onPhone()
    renderOrders(fakeOrdersApi(pricedWeek()))
    await userEvent.click(await screen.findByRole('button', { name: /^Tor\. 10\. dec\.,/ }))

    expect(screen.getByRole('listitem', { name: /Spinat/ })).not.toHaveTextContent('kr. pr. kg')
    await userEvent.click(screen.getByRole('button', { name: 'Bestil Spinat' }))
    expect(await screen.findByRole('dialog')).toHaveTextContent('Tor. 10. dec., 130 kr. pr. kg')
  })
})

describe('kitchens see each other’s orders (US-BE-02)', () => {
  function dayHead(day: RegExp) {
    return screen
      .getAllByRole('columnheader')
      .find((head) => day.test(head.querySelector('.app-order-day-title')?.textContent ?? ''))!
  }

  /** Ten crops ordered by the other kitchen on Friday: a busy day. */
  function busyFriday(): OrderWeek {
    return week(
      Array.from({ length: 10 }, (_, index) =>
        row({
          itemId: `item-${index}`,
          cropId: `crop-${index}`,
          lines: [line(`b-${index}`, RESTAURANT_B, '2026-12-11', 1)],
        }),
      ),
    )
  }

  it('AC1: the other kitchen’s lines are marked with its customer, also for screen readers', async () => {
    renderOrders()
    await grid()

    const cell = screen.getByRole('button', { name: /^Spinat, tor\. 10\. dec\./ })
    expect(cell.querySelectorAll('.app-order-other .hv-cust-kobber')).toHaveLength(2)
    expect(cell).toHaveAccessibleName(/Restaurant B 1 × kasse, Restaurant B 1 × halv kasse$/)
  })

  it('AC1: the panel has only the kitchen’s own lines, so the other kitchen’s cannot be edited', async () => {
    renderOrders()
    const panel = await openCell('Spinat', /tor\. 10\. dec\./)

    expect(within(panel).getAllByRole('listitem')).toHaveLength(1)
    expect(within(panel).getByRole('button', { name: 'Fjern 2 × kasse' })).toBeInTheDocument()
    expect(panel).not.toHaveTextContent('Restaurant B')
    expect(panel).not.toHaveTextContent('halv kasse')
  })

  it('AC1: a cell with only the other kitchen’s lines on a crop that cannot be ordered cannot be opened', async () => {
    const paused = week([
      row({
        itemId: 'kale-item',
        cropId: 'kale',
        status: 'PAUSE',
        orderable: false,
        lines: [line('b1', RESTAURANT_B, '2026-12-10', 1)],
      }),
    ])
    renderOrders(fakeOrdersApi(paused))
    const table = await grid()

    expect(within(table).queryByRole('button', { name: /^Grønkål, tor\. 10\. dec\./ })).toBeNull()
    expect(gridRow('Grønkål')).toHaveTextContent('1 × kasse')
  })

  it('AC3: every day shows the crops to harvest for both kitchens: "2 at høste"', async () => {
    renderOrders()
    await grid()

    expect(dayHead(/^Tor\. 10\./)).toHaveTextContent('2 at høste')
    expect(dayHead(/^Fre\. 11\./)).toHaveTextContent('0 at høste')
    expect(
      within(dayHead(/^Tor\. 10\./)).getByRole('img', {
        name: '2 afgrøder at høste for begge køkkener',
      }),
    ).toBeInTheDocument()
  })

  it('AC3: a day with 10 or more is busy, and the bar is full at 30', async () => {
    renderOrders(fakeOrdersApi(busyFriday()))
    await grid()

    const friday = within(dayHead(/^Fre\. 11\./)).getByRole('img', {
      name: '10 afgrøder at høste for begge køkkener, en travl dag',
    })
    const bar = friday.querySelector<HTMLElement>('.hv-busy-bar')!
    expect(bar).toHaveAttribute('data-busy', 'true')
    expect(bar.style.width).toBe('33%')
    expect(
      dayHead(/^Tor\. 10\./)
        .querySelector('.hv-busy-bar')!
        .hasAttribute('data-busy'),
    ).toBe(false)
  })

  it('AC3: the number follows the kitchen’s own order as soon as it is saved', async () => {
    renderOrders()
    const panel = await openCell('Rucola', /fre\. 11\. dec\./)

    await userEvent.click(within(panel).getByRole('button', { name: 'Tilføj til fredag' }))

    await screen.findByRole('status')
    expect(dayHead(/^Fre\. 11\./)).toHaveTextContent('1 at høste')
  })

  it('AC3: the bottom of the page explains the number on an iPad', async () => {
    renderOrders()
    await grid()

    expect(
      screen.getByText(/at høste: afgrøder pr\. køkken den dag\. 10 eller flere er en travl dag\./),
    ).toBeInTheDocument()
  })

  it('AC3: on a phone each day card shows the number, and the page has no explanation at the bottom', async () => {
    onPhone()
    renderOrders()

    const thursday = await screen.findByRole('button', {
      name: 'Tor. 10. dec., 2 afgrøder at høste for begge køkkener',
    })
    expect(thursday.querySelector('.hv-busy')).toHaveTextContent('2')
    expect(screen.queryByText(/en travl dag\./)).not.toBeInTheDocument()
  })
})
