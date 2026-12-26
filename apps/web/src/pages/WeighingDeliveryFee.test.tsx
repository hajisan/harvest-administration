import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { CropsApi } from '../crops/cropsApi'
import type { Customer, CustomersApi } from '../customers/customersApi'
import type { DeliveryFeeFailure, DeliveryFeesApi } from '../deliveryfees/deliveryFeesApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { TodaysHarvestApi } from '../todaysharvest/todaysHarvestApi'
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

/** Restaurant A and B can get the fee. The farm shop is not invoiced, Restaurant C has no switch. */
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

/** Restaurant B already has the fee today. A failure answers every change. */
function fakeDeliveryFeesApi(failure?: DeliveryFeeFailure) {
  const change = vi.fn(async () =>
    failure ? { ok: false as const, reason: failure } : { ok: true as const, value: null },
  )
  const api: DeliveryFeesApi = {
    rates: vi.fn(),
    setRate: vi.fn(),
    setOn: vi.fn(async (day: string) => ({
      ok: true as const,
      value: [{ customerId: 'restaurant-b', deliveredOn: day }],
    })),
    change,
  }
  return { api, change }
}

function renderWeighing(deliveryFeesApi: DeliveryFeesApi) {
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
          />
        ),
      },
    ],
    { initialEntries: ['/vejning'] },
  )
  render(<RouterProvider router={router} />)
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('Vejning: the delivery fee switch (US-PR-07)', () => {
  it('AC2 and AC8: one switch per invoiced customer with «Kan få leveringsgebyr», named after the customer', async () => {
    const { api } = fakeDeliveryFeesApi()
    renderWeighing(api)

    // The disc is hidden from screen readers, so the switch is named by its text.
    expect(await screen.findAllByRole('switch')).toHaveLength(2)
    expect(screen.getByRole('switch', { name: 'Restaurant A leveret af gartner' })).toBeVisible()
    expect(screen.getByRole('switch', { name: 'Restaurant B leveret af gartner' })).toBeVisible()
    expect(api.setOn).toHaveBeenCalledWith(TODAY)
  })

  it('AC2: shows the fee already set today as on', async () => {
    renderWeighing(fakeDeliveryFeesApi().api)

    expect(
      await screen.findByRole('switch', { name: 'Restaurant B leveret af gartner' }),
    ).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('switch', { name: 'Restaurant A leveret af gartner' })).toHaveAttribute(
      'aria-checked',
      'false',
    )
  })

  it('AC2: turning it on sets the fee for the customer and today, also before the first weighing', async () => {
    const { api, change } = fakeDeliveryFeesApi()
    renderWeighing(api)

    const toggle = await screen.findByRole('switch', { name: 'Restaurant A leveret af gartner' })
    await userEvent.click(toggle)

    expect(change).toHaveBeenCalledWith('restaurant-a', TODAY, true)
    expect(toggle).toHaveAttribute('aria-checked', 'true')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Levering til Restaurant A i dag er noteret',
    )
  })

  it('AC4: turning it off removes the fee', async () => {
    const { api, change } = fakeDeliveryFeesApi()
    renderWeighing(api)

    const toggle = await screen.findByRole('switch', { name: 'Restaurant B leveret af gartner' })
    await userEvent.click(toggle)

    expect(change).toHaveBeenCalledWith('restaurant-b', TODAY, false)
    expect(toggle).toHaveAttribute('aria-checked', 'false')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Levering til Restaurant B i dag er fjernet',
    )
  })

  it('goes back and says why when the fee cannot be set, e.g. without an amount', async () => {
    const { api } = fakeDeliveryFeesApi('conflict')
    renderWeighing(api)

    const toggle = await screen.findByRole('switch', { name: 'Restaurant A leveret af gartner' })
    await userEvent.click(toggle)

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(screen.getByText(/Leveringen til Restaurant A er ikke noteret\./)).toBeInTheDocument()
  })

  it('without a connection the switch goes back and the banner says so', async () => {
    const { api } = fakeDeliveryFeesApi('unavailable')
    renderWeighing(api)

    const toggle = await screen.findByRole('switch', { name: 'Restaurant A leveret af gartner' })
    await userEvent.click(toggle)

    await waitFor(() => expect(toggle).toHaveAttribute('aria-checked', 'false'))
    expect(
      screen.getByText('Leveringen til Restaurant A er ikke noteret. Der er ingen forbindelse.'),
    ).toBeInTheDocument()
  })

  it('on a phone the switches stand in the row under the header', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    renderWeighing(fakeDeliveryFeesApi().api)

    const toggle = await screen.findByRole('switch', { name: 'Restaurant A leveret af gartner' })
    const row = toggle.closest('.hv-pagehead-row')
    expect(row).not.toBeNull()
    expect(within(row as HTMLElement).getAllByRole('switch')).toHaveLength(2)
  })
})
