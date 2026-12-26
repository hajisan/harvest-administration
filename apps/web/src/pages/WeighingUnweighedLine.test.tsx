import { act, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { CropsApi } from '../crops/cropsApi'
import type { Customer, CustomersApi } from '../customers/customersApi'
import type { DeliveryFeesApi } from '../deliveryfees/deliveryFeesApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { TodaysHarvestApi } from '../todaysharvest/todaysHarvestApi'
import type {
  UnweighedLine,
  UnweighedLineFailure,
  UnweighedLinesApi,
} from '../unweighedlines/unweighedLinesApi'
import type { WeighingsApi } from '../weighing/weighingsApi'

/** Sunday 13 December 2026, the day on the device. Names are made up. */
const TODAY = '2026-12-13'

const gardener: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}

function customer(
  id: string,
  name: string,
  tagColour: Customer['tagColour'],
  options: Partial<Customer> = {},
): Customer {
  return {
    id,
    name,
    invoiced: true,
    deliveryFeeApplies: true,
    archived: false,
    tagColour,
    ...options,
  }
}

/** Restaurant A and B are invoiced. The farm shop is not, and the old restaurant is archived. */
const customers: Customer[] = [
  customer('restaurant-a', 'Restaurant A', 'BLAABAER'),
  customer('restaurant-b', 'Restaurant B', 'KOBBER'),
  customer('restaurant-c', 'Restaurant C', 'FJORD', { deliveryFeeApplies: false }),
  customer('farm-shop', 'Gårdbutik', 'HINDBAER', { invoiced: false }),
  customer('old-restaurant', 'Gammel Restaurant', 'MULD', { archived: true }),
]

const authApi: AuthApi = {
  currentUser: vi.fn(async () => gardener),
  logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
  changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
  logOut: vi.fn(async () => undefined),
}

const cropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({
    ok: true as const,
    value: [{ id: 'kale', name: 'Grønkål', categoryId: 'c', containerIds: [], archived: false }],
  })),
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
  list: vi.fn(async () => ({ ok: true as const, value: customers })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  change: vi.fn(),
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

/** No weighings yet today: the switch is set before the first weighing. */
const weighingsApi: WeighingsApi = {
  onDay: vi.fn(async () => ({ ok: true as const, value: [] })),
  register: vi.fn(),
  missingPrices: vi.fn(async () => ({ ok: true as const, value: [] })),
  setFree: vi.fn(),
  useValidPrice: vi.fn(),
  correct: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  history: vi.fn(async () => ({ ok: true as const, value: [] })),
}

const harvestApi: TodaysHarvestApi = {
  onDay: vi.fn(async (day: string) => ({ ok: true as const, value: { day, lines: [] } })),
  setHarvested: vi.fn(),
  toWeigh: vi.fn(async () => ({ ok: true as const, value: [] })),
  weighLine: vi.fn(),
  setClosed: vi.fn(),
}

const deliveryFeesApi: DeliveryFeesApi = {
  rates: vi.fn(),
  setRate: vi.fn(),
  setOn: vi.fn(async () => ({ ok: true as const, value: [] })),
  change: vi.fn(),
}

function line(id: string, options: Partial<UnweighedLine> = {}): UnweighedLine {
  return {
    id,
    customerId: 'restaurant-b',
    lineDate: TODAY,
    source: 'VEJNING',
    description: 'Spand med blomster',
    quantity: 3,
    unitPrice: 200,
    amount: 600,
    ...options,
  }
}

/**
 * Answers like the API: a new line gets an id and its amount, a key sent again answers the line
 * saved with it, and a removed line leaves the day's list. A failure answers every save first.
 */
function fakeUnweighedLinesApi(
  initial: UnweighedLine[] = [],
  failures: UnweighedLineFailure[] = [],
) {
  const lines = new Map(initial.map((each) => [each.id, each]))
  const byKey = new Map<string, UnweighedLine>()
  const pending = [...failures]
  const api: UnweighedLinesApi = {
    registeredOn: vi.fn(async () => ({ ok: true as const, value: [...lines.values()] })),
    register: vi.fn(async (input) => {
      const failure = pending.shift()
      if (failure) return { ok: false as const, reason: failure }
      const saved =
        byKey.get(input.idempotencyKey) ??
        line(`line-${byKey.size + 1}`, {
          customerId: input.customerId,
          lineDate: input.lineDate,
          source: input.source,
          description: input.description,
          quantity: input.quantity,
          unitPrice: input.unitPrice,
          amount: (input.quantity * Math.round(input.unitPrice * 100)) / 100,
        })
      byKey.set(input.idempotencyKey, saved)
      lines.set(saved.id, saved)
      return { ok: true as const, value: saved }
    }),
    change: vi.fn(async (id, input) => {
      const changed = {
        ...(lines.get(id) as UnweighedLine),
        ...input,
        amount: (input.quantity * Math.round(input.unitPrice * 100)) / 100,
      }
      lines.set(id, changed)
      return { ok: true as const, value: changed }
    }),
    remove: vi.fn(async (id: string) => {
      lines.delete(id)
      return { ok: true as const, value: null }
    }),
  }
  return api
}

function renderWeighing(unweighedLinesApi: UnweighedLinesApi) {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <App
            authApi={authApi}
            cropsApi={cropsApi}
            customersApi={customersApi}
            containersApi={containersApi}
            organisationApi={organisationApi}
            weighingsApi={weighingsApi}
            weighingToday={TODAY}
            todaysHarvestApi={harvestApi}
            todaysHarvestToday={TODAY}
            deliveryFeesApi={deliveryFeesApi}
            unweighedLinesApi={unweighedLinesApi}
          />
        ),
      },
    ],
    { initialEntries: ['/vejning'] },
  )
  render(<RouterProvider router={router} />)
}

/** «Tilføj», then «Linje uden vejning». */
async function openNewLine() {
  await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
  await userEvent.click(screen.getByRole('menuitem', { name: 'Linje uden vejning' }))
  return screen.getByRole('dialog', { name: 'Linje uden vejning' })
}

async function fillIn(sheet: HTMLElement, text: string, quantity: string, price: string) {
  const textField = within(sheet).getByLabelText('Tekst')
  await userEvent.clear(textField)
  if (text) await userEvent.type(textField, text)
  const quantityField = within(sheet).getByLabelText('Antal')
  await userEvent.clear(quantityField)
  if (quantity) await userEvent.type(quantityField, quantity)
  const priceField = within(sheet).getByLabelText('Pris pr. stk.')
  await userEvent.clear(priceField)
  if (price) await userEvent.type(priceField, price)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Vejning: lines without a weighing (US-MO-04)', () => {
  it('AC1: adds a line for today with text, quantity and price per piece, and lists it under «Uden vejning»', async () => {
    const api = fakeUnweighedLinesApi()
    renderWeighing(api)

    const sheet = await openNewLine()
    await fillIn(sheet, 'Spand med blomster', '3', '200')
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Restaurant B' }))
    expect(within(sheet).getByText('600,00 kr.')).toBeInTheDocument()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))

    expect(api.register).toHaveBeenCalledWith(
      expect.objectContaining({
        customerId: 'restaurant-b',
        lineDate: TODAY,
        source: 'VEJNING',
        description: 'Spand med blomster',
        quantity: 3,
        unitPrice: 200,
        idempotencyKey: expect.any(String),
      }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Spand med blomster til Restaurant B er gemt',
    )
    const group = screen.getByRole('list', { name: 'Uden vejning' })
    const row = within(group).getByRole('listitem', { name: 'Spand med blomster' })
    expect(row).toHaveTextContent('3 × 200,00 kr.')
    expect(row).toHaveTextContent('600,00 kr.')
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
  })

  it('the menu item has the flower icon, and the group is not shown without lines', async () => {
    renderWeighing(fakeUnweighedLinesApi())

    await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
    const item = screen.getByRole('menuitem', { name: 'Linje uden vejning' })
    expect(item.querySelector('svg')).not.toBeNull()
    expect(screen.queryByRole('list', { name: 'Uden vejning' })).not.toBeInTheDocument()
  })

  it('AC4: only invoiced customers that are not archived can be chosen', async () => {
    renderWeighing(fakeUnweighedLinesApi())

    const sheet = await openNewLine()

    expect(
      within(sheet)
        .getAllByRole('radio')
        .map((radio) => radio.textContent),
    ).toEqual(['RRestaurant A', 'RRestaurant B', 'RRestaurant C'])
  })

  it('AC7: a missing text, a quantity below 1 or a negative price is not sent and says what to write', async () => {
    const api = fakeUnweighedLinesApi()
    renderWeighing(api)

    const sheet = await openNewLine()
    await fillIn(sheet, '', '0', '-5')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))

    expect(within(sheet).getByText('Skriv, hvad linjen er, fx spand med blomster.')).toBeVisible()
    expect(within(sheet).getByText('Skriv et antal fra 1 til 9999.')).toBeVisible()
    expect(within(sheet).getByText('Skriv prisen pr. stk., fx 200 eller 12,50.')).toBeVisible()
    expect(within(sheet).getByText('Vælg kunden.')).toBeVisible()
    expect(api.register).not.toHaveBeenCalled()
  })

  it('AC8: saving again after no connection sends the same key, so the line is saved once', async () => {
    const api = fakeUnweighedLinesApi([], ['unavailable'])
    renderWeighing(api)

    const sheet = await openNewLine()
    await fillIn(sheet, 'Spand med blomster', '3', '200')
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Restaurant B' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))
    expect(
      await within(sheet).findByText('Linjen er ikke gemt. Der er ingen forbindelse.'),
    ).toBeVisible()
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))

    await screen.findByRole('status')
    const keys = vi.mocked(api.register).mock.calls.map(([input]) => input.idempotencyKey)
    expect(keys).toHaveLength(2)
    expect(keys[0]).toBe(keys[1])
  })

  it('AC5: a line opens to be changed, and the row shows the change', async () => {
    const api = fakeUnweighedLinesApi([line('line-1')])
    renderWeighing(api)

    await userEvent.click(
      await screen.findByRole('button', { name: 'Ret Spand med blomster til Restaurant B' }),
    )
    const sheet = screen.getByRole('dialog', { name: 'Ret linje uden vejning' })
    expect(within(sheet).getByLabelText('Tekst')).toHaveValue('Spand med blomster')
    await fillIn(sheet, 'To spande', '2', '150')
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem ændring' }))

    expect(api.change).toHaveBeenCalledWith('line-1', {
      customerId: 'restaurant-b',
      description: 'To spande',
      quantity: 2,
      unitPrice: 150,
    })
    const row = await screen.findByRole('listitem', { name: 'To spande' })
    expect(row).toHaveTextContent('300,00 kr.')
  })

  it('AC5: «Slet linje» asks first, and the removed line leaves the list', async () => {
    const api = fakeUnweighedLinesApi([line('line-1')])
    renderWeighing(api)

    await userEvent.click(
      await screen.findByRole('button', { name: 'Ret Spand med blomster til Restaurant B' }),
    )
    await userEvent.click(screen.getByRole('button', { name: 'Slet linje' }))
    const confirm = screen.getByRole('dialog', { name: 'Slet linje?' })
    await userEvent.click(within(confirm).getByRole('button', { name: 'Slet linje' }))

    expect(api.remove).toHaveBeenCalledWith('line-1')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Spand med blomster til Restaurant B er slettet',
    )
    expect(screen.queryByRole('list', { name: 'Uden vejning' })).not.toBeInTheDocument()
  })

  it('#162: the button says it is saving, the fields are locked, and another tap sends nothing', async () => {
    let answer: (value: Awaited<ReturnType<UnweighedLinesApi['register']>>) => void = () => {}
    const register = vi.fn<UnweighedLinesApi['register']>(
      () =>
        new Promise((resolve) => {
          answer = resolve
        }),
    )
    renderWeighing({ ...fakeUnweighedLinesApi(), register })
    const sheet = await openNewLine()
    await fillIn(sheet, 'Spand med blomster', '3', '200')
    await userEvent.click(within(sheet).getByRole('radio', { name: 'Restaurant B' }))
    await userEvent.click(within(sheet).getByRole('button', { name: 'Gem linje' }))

    const button = within(sheet).getByRole('button', { name: 'Gemmer …' })
    expect(button).toHaveAttribute('aria-disabled', 'true')
    expect(within(sheet).getByLabelText('Tekst').closest('[inert]')).not.toBeNull()
    await userEvent.click(button)
    await userEvent.click(within(sheet).getByRole('button', { name: 'Luk' }))
    expect(register).toHaveBeenCalledTimes(1)
    expect(sheet).toBeInTheDocument()

    await act(async () => answer({ ok: false, reason: 'unavailable' }))
    expect(within(sheet).getByRole('alert')).toHaveTextContent('Linjen er ikke gemt.')
    expect(within(sheet).getByLabelText('Tekst')).toHaveValue('Spand med blomster')
    expect(within(sheet).getByLabelText('Tekst').closest('[inert]')).toBeNull()
  })

  it('reads the lines of today, the day on the device', async () => {
    const api = fakeUnweighedLinesApi([line('line-1')])
    renderWeighing(api)

    expect(await screen.findByRole('list', { name: 'Uden vejning' })).toBeInTheDocument()
    expect(api.registeredOn).toHaveBeenCalledWith(TODAY)
  })
})
