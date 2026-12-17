import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type {
  HarvestLine,
  TodaysHarvestApi,
  TodaysHarvestFailure,
} from '../todaysharvest/todaysHarvestApi'

/** Tuesday 8 December 2026, the day on the device. */
const TODAY = '2026-12-08'

const gardener: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}

function crop(id: string, name: string): Crop {
  return { id, name, categoryId: 'leaves', containerIds: ['crate', 'tub'], archived: false }
}

const authApi: AuthApi = {
  currentUser: vi.fn(async () => gardener),
  logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
  changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
  logOut: vi.fn(async () => undefined),
}

const cropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({
    ok: true as const,
    value: [crop('spinach', 'Spinat'), crop('kale', 'Grønkål'), crop('sage', 'Salvie')],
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

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      { id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 },
      { id: 'tub', name: '1 L kondibøtte', icon: 'TUB' as const, tareGrams: 130 },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

function line(
  id: string,
  customerId: string,
  cropId: string,
  extra: Partial<HarvestLine> = {},
): HarvestLine {
  return {
    id,
    customerId,
    cropId,
    deliveryDate: TODAY,
    containerCount: 2,
    containerId: 'crate',
    planStatus: 'IN_SEASON',
    harvested: false,
    ...extra,
  }
}

const todaysLines = [
  line('a-spinach', 'restaurant-a', 'spinach', { note: 'Gerne de små blade' }),
  line('a-kale', 'restaurant-a', 'kale', { harvested: true, harvestedAt: `${TODAY}T07:00:00Z` }),
  line('b-sage', 'restaurant-b', 'sage', {
    containerCount: 1,
    containerId: 'tub',
    planStatus: 'LAST_TIME',
  }),
]

/** Answers like the API: the mark is saved unless a failure is given. */
function fakeApi(
  options: {
    lines?: HarvestLine[]
    nextDayWithLines?: string
    failure?: TodaysHarvestFailure
  } = {},
) {
  const lines = options.lines ?? todaysLines
  const setHarvested = vi.fn(async (lineId: string, harvested: boolean) => {
    if (options.failure) return { ok: false as const, reason: options.failure }
    const found = lines.find((each) => each.id === lineId) as HarvestLine
    return { ok: true as const, value: { ...found, harvested } }
  })
  const api: TodaysHarvestApi = {
    onDay: vi.fn(async (day: string) => ({
      ok: true as const,
      value: {
        day,
        lines,
        ...(options.nextDayWithLines ? { nextDayWithLines: options.nextDayWithLines } : {}),
      },
    })),
    setHarvested,
    toWeigh: vi.fn(),
    weighLine: vi.fn(),
    setClosed: vi.fn(),
  }
  return { api, setHarvested }
}

function renderPage(api: TodaysHarvestApi) {
  render(
    <MemoryRouter initialEntries={['/gartner']}>
      <App
        authApi={authApi}
        cropsApi={cropsApi}
        customersApi={customersApi}
        containersApi={containersApi}
        organisationApi={organisationApi}
        todaysHarvestApi={api}
        todaysHarvestToday={TODAY}
      />
    </MemoryRouter>,
  )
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

describe('mark today’s harvest per customer (US-DH-01)', () => {
  it("US-MD-07 AC1: each customer's group has the customer's colour", async () => {
    onPhone()
    renderPage(fakeApi().api)

    const groupA = await screen.findByRole('list', { name: 'Restaurant A' })
    const groupB = screen.getByRole('list', { name: 'Restaurant B' })

    expect(groupA.querySelector('.hv-disc-blaabaer')).toHaveTextContent('R')
    expect(groupB.querySelector('.hv-disc-kobber')).toHaveTextContent('R')
  })

  it('AC1: groups today’s orders by customer on a phone', async () => {
    onPhone()
    renderPage(fakeApi().api)

    const groupA = await screen.findByRole('list', { name: 'Restaurant A' })
    const groupB = screen.getByRole('list', { name: 'Restaurant B' })

    expect(within(groupA).getByText('1 af 2')).toBeInTheDocument()
    expect(
      within(groupA)
        .getAllByRole('checkbox')
        .map((box) => box.getAttribute('aria-label')),
    ).toEqual(['Grønkål til Restaurant A høstet', 'Spinat til Restaurant A høstet'])
    expect(within(groupA).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent(
      'Gerne de små blade',
    )
    expect(within(groupB).getByRole('listitem', { name: 'Salvie' })).toHaveTextContent(
      '1 × 1 L kondibøtte',
    )
    expect(screen.getByText('1 af 3 høstet')).toBeInTheDocument()
  })

  it('AC2: marking a line harvested shows the harvested badge and counts it', async () => {
    onPhone()
    const { api, setHarvested } = fakeApi()
    renderPage(api)

    const spinach = await screen.findByRole('checkbox', { name: 'Spinat til Restaurant A høstet' })
    expect(spinach).toHaveAttribute('aria-checked', 'false')
    await userEvent.click(spinach)

    expect(setHarvested).toHaveBeenCalledWith('a-spinach', true)
    expect(spinach).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('listitem', { name: 'Spinat' })).toHaveTextContent('Høstet')
    expect(screen.getByText('2 af 3 høstet')).toBeInTheDocument()
    expect(screen.getByRole('progressbar', { name: 'Høstet i dag' })).toHaveAttribute(
      'aria-valuenow',
      '2',
    )
  })

  it('AC3: tapping again undoes the mark', async () => {
    onPhone()
    const { api, setHarvested } = fakeApi()
    renderPage(api)

    const kale = await screen.findByRole('checkbox', { name: 'Grønkål til Restaurant A høstet' })
    await userEvent.click(kale)

    expect(setHarvested).toHaveBeenCalledWith('a-kale', false)
    expect(kale).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('listitem', { name: 'Grønkål' })).toHaveTextContent('Ikke høstet')
    expect(screen.getByText('0 af 3 høstet')).toBeInTheDocument()
  })

  it('AC2 and AC3 on an iPad: the chosen line is marked and unmarked with the button', async () => {
    const { api, setHarvested } = fakeApi()
    renderPage(api)

    const detail = await screen.findByRole('region', { name: 'Valgt bestilling' })
    expect(within(detail).getByRole('heading', { name: 'Spinat' })).toBeInTheDocument()
    expect(within(detail).getByText('Til Restaurant A, bestilt 2 × kasse')).toBeInTheDocument()
    expect(within(detail).getByText('Note fra Restaurant A')).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: /^Markér som høstet/ }))
    expect(setHarvested).toHaveBeenLastCalledWith('a-spinach', true)
    expect(screen.getByText('af 3 linjer høstet')).toHaveTextContent('2 af 3 linjer høstet')

    await userEvent.click(screen.getByRole('button', { name: /^Markér som ikke høstet/ }))
    expect(setHarvested).toHaveBeenLastCalledWith('a-spinach', false)
    expect(screen.getByText('af 3 linjer høstet')).toHaveTextContent('1 af 3 linjer høstet')
  })

  it('shows "Sidste gang i sæsonen" for a crop on the plan for the last time', async () => {
    renderPage(fakeApi().api)

    await userEvent.click(await screen.findByRole('button', { name: /Salvie/ }))

    const detail = screen.getByRole('region', { name: 'Valgt bestilling' })
    expect(within(detail).getByText('Sidste gang i sæsonen.')).toBeInTheDocument()
  })

  it('filters the list on one customer', async () => {
    onPhone()
    renderPage(fakeApi().api)

    await userEvent.click(
      await screen.findByRole('button', { name: 'Restaurant B, 1 ikke høstet' }),
    )

    expect(screen.queryByRole('list', { name: 'Restaurant A' })).not.toBeInTheDocument()
    expect(screen.getByRole('list', { name: 'Restaurant B' })).toBeInTheDocument()
  })

  it('takes a mark back and says so when it is not saved', async () => {
    onPhone()
    renderPage(fakeApi({ failure: 'unavailable' }).api)

    const spinach = await screen.findByRole('checkbox', { name: 'Spinat til Restaurant A høstet' })
    await userEvent.click(spinach)

    expect(spinach).toHaveAttribute('aria-checked', 'false')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Spinat til Restaurant A er ikke markeret som høstet. Der er ingen forbindelse.',
    )
  })

  it('US-VE-04: a line with weighings stays harvested, and the message says it is weighed', async () => {
    onPhone()
    renderPage(fakeApi({ failure: 'day-closed' }).api)

    const kale = await screen.findByRole('checkbox', { name: 'Grønkål til Restaurant A høstet' })
    await userEvent.click(kale)

    expect(kale).toHaveAttribute('aria-checked', 'true')
    expect(screen.getByRole('alert')).toHaveTextContent(
      'Grønkål til Restaurant A er stadig markeret som høstet. Der er vejet på den under Vejning.',
    )
  })

  it('without orders names the weekday and the next day with orders with the date helper', async () => {
    renderPage(fakeApi({ lines: [], nextDayWithLines: '2026-12-14' }).api)

    expect(
      await screen.findByRole('heading', { name: 'Ingen bestillinger i dag' }),
    ).toBeInTheDocument()
    expect(
      screen.getByText(
        'Køkkenerne har ikke bestilt noget til tirsdag. Næste bestilling er til man. 14. dec.',
      ),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gå til Høstliste' })).toBeInTheDocument()
  })
})
