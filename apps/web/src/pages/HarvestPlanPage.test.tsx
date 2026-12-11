import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type {
  HarvestPlan,
  HarvestPlanItem,
  HarvestPlansApi,
  HarvestPlanWeek,
} from '../harvestplans/harvestPlansApi'
import type { OrganisationApi } from '../organisation/organisationApi'

/** Wednesday of week 50 in 2026, so week 49 and earlier are closed. */
const TODAY = '2026-12-09'

const FICTIONAL_CERT_NUMBER = 'DK-ØKO-000'

const gardener: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}

function crop(id: string, name: string, categoryId = 'leaves'): Crop {
  return { id, name, categoryId, containerIds: ['crate'], archived: false }
}

const spinach = crop('spinach', 'Spinat')
const kale = crop('kale', 'Grønkål', 'cabbages')

function item(id: string, cropId: string, status: HarvestPlanItem['status'], count?: number) {
  return count === undefined
    ? { id, cropId, status }
    : { id, cropId, status, containerCount: count, containerId: 'crate' }
}

function plan(isoWeek: number, items: HarvestPlanItem[]): HarvestPlan {
  return { id: `plan-${isoWeek}`, isoYear: 2026, isoWeek, closed: isoWeek < 50, items }
}

/**
 * Keeps plans per week like the API: a week before week 50 is closed, and a new plan is a copy of
 * the week before, or empty if that week has none (AC1, AC2).
 */
function fakeHarvestPlansApi(initial: HarvestPlan[] = []): HarvestPlansApi {
  const plans = new Map(initial.map((p) => [p.isoWeek, p]))
  return {
    week: vi.fn(async (isoYear: number, isoWeek: number) => {
      const found = plans.get(isoWeek)
      const value: HarvestPlanWeek = {
        isoYear,
        isoWeek,
        closed: isoWeek < 50,
        previousWeekHasPlan: plans.has(isoWeek - 1),
        ...(found ? { plan: found } : {}),
      }
      return { ok: true as const, value }
    }),
    create: vi.fn(async (_isoYear: number, isoWeek: number) => {
      const previous = plans.get(isoWeek - 1)
      const created = plan(
        isoWeek,
        (previous?.items ?? []).map((copied) => ({ ...copied, id: `${copied.id}-copy` })),
      )
      plans.set(isoWeek, created)
      return { ok: true as const, value: created }
    }),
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

function fakeCropsApi(): CropsApi {
  return {
    listCrops: vi.fn(async () => ({ ok: true as const, value: [spinach, kale] })),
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
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [{ id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 }],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

function organisationApi(organicCertNumber?: string): OrganisationApi {
  return {
    own: vi.fn(async () => ({
      ok: true as const,
      value: { name: 'Example Farm', ...(organicCertNumber ? { organicCertNumber } : {}) },
    })),
    changeOrganicCertNumber: vi.fn(),
  }
}

function renderPlan(api: HarvestPlansApi, certNumber: string | undefined = FICTIONAL_CERT_NUMBER) {
  render(
    <MemoryRouter initialEntries={['/hoestliste']}>
      <App
        authApi={fakeAuthApi(gardener)}
        cropsApi={fakeCropsApi()}
        containersApi={containersApi}
        organisationApi={organisationApi(certNumber)}
        harvestPlansApi={api}
        harvestPlanToday={TODAY}
      />
    </MemoryRouter>,
  )
}

async function cropList() {
  return screen.findByRole('region', { name: 'Afgrøder' })
}

async function goToWeek(label: string) {
  await userEvent.click(await screen.findByRole('button', { name: label }))
}

describe('the week’s harvest plan from last week (US-HL-01)', () => {
  it('AC1: creating week 50 copies the crops, statuses and quantities of week 49', async () => {
    const api = fakeHarvestPlansApi([
      plan(49, [item('a', spinach.id, 'IN_SEASON', 3), item('b', kale.id, 'PAUSE')]),
    ])
    renderPlan(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Kopiér forrige uge' }))

    expect(api.create).toHaveBeenCalledWith(2026, 50)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Høstlisten for uge 50 er oprettet, kopieret fra uge 49',
    )
    const list = await cropList()
    expect(within(list).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent('I sæson')
    expect(within(list).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent('3 × kasse')
    expect(within(list).getByRole('listitem', { name: 'Grønkål' })).toHaveTextContent('Pause')
    expect(screen.queryByText(/er afsluttet/)).not.toBeInTheDocument()
  })

  it('AC1: the copied plan is in an open week, without the closed banner', async () => {
    renderPlan(fakeHarvestPlansApi([plan(49, []), plan(50, [item('a', spinach.id, 'NEW', 2)])]))

    expect(within(await cropList()).getByRole('listitem', { name: 'Spinat' })).toHaveTextContent(
      'Ny',
    )
    expect(screen.queryByText(/er afsluttet/)).not.toBeInTheDocument()
  })

  it('AC2: without a plan last week, the new plan starts empty', async () => {
    const api = fakeHarvestPlansApi()
    renderPlan(api)

    expect(
      await screen.findByText('Uge 49 har ingen høstliste, så den nye starter tom.'),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Opret høstliste for uge 50' }))

    expect(api.create).toHaveBeenCalledWith(2026, 50)
    expect(
      await screen.findByRole('heading', { name: 'Ingen afgrøder på høstlisten for uge 50' }),
    ).toBeInTheDocument()
  })

  it('AC3: a past week is read-only, with a banner and the values as text', async () => {
    renderPlan(fakeHarvestPlansApi([plan(49, [item('a', spinach.id, 'LAST_TIME', 3)])]))

    await goToWeek('Vis uge 49')

    expect(await screen.findByText(/Uge 49 er afsluttet og kan ikke ændres/)).toBeInTheDocument()
    const list = await cropList()
    await userEvent.click(within(list).getByRole('button', { name: /Spinat/ }))
    const detail = await screen.findByRole('region', { name: 'Spinat' })
    expect(within(detail).getByText('Sidste gang')).toBeInTheDocument()
    expect(within(detail).getByText('3 × kasse')).toBeInTheDocument()
    expect(within(detail).queryByRole('button')).not.toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Kopiér|Opret|Bekræft/ })).not.toBeInTheDocument()
  })

  it('AC3: a past week without a plan offers neither a copy nor a confirm button', async () => {
    renderPlan(fakeHarvestPlansApi([plan(47, [])]))

    await goToWeek('Vis uge 49')

    expect(await screen.findByRole('heading', { name: 'Ingen høstliste for uge 49' })).toBeVisible()
    expect(screen.getByText(/Uge 49 er afsluttet/)).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: /Kopiér|Opret|Bekræft/ })).not.toBeInTheDocument()
  })

  it('AC5: a week without a plan offers "Kopiér forrige uge"', async () => {
    renderPlan(fakeHarvestPlansApi([plan(49, [item('a', spinach.id, 'IN_SEASON', 1)])]))

    expect(
      await screen.findByRole('heading', { name: 'Ingen høstliste for uge 50 endnu' }),
    ).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Kopiér forrige uge' })).toBeInTheDocument()
  })

  it('AC5: a week that has a plan does not offer it', async () => {
    renderPlan(
      fakeHarvestPlansApi([
        plan(49, [item('a', spinach.id, 'IN_SEASON', 1)]),
        plan(50, [item('b', spinach.id, 'IN_SEASON', 1)]),
      ]),
    )

    await cropList()
    expect(screen.queryByRole('button', { name: 'Kopiér forrige uge' })).not.toBeInTheDocument()
  })

  it('AC6: shows the farm’s organic certification number', async () => {
    renderPlan(fakeHarvestPlansApi())

    expect(await screen.findByText(`Økologinummer ${FICTIONAL_CERT_NUMBER}`)).toBeInTheDocument()
  })

  it('moves to the next week across the arrows, with its dates', async () => {
    const api = fakeHarvestPlansApi()
    renderPlan(api)

    await goToWeek('Vis uge 51')

    expect(await screen.findByText('14–20. dec.')).toBeInTheDocument()
    expect(api.week).toHaveBeenLastCalledWith(2026, 51)
  })

  it('lists the crops by category, paused crops without a quantity', async () => {
    renderPlan(
      fakeHarvestPlansApi([
        plan(50, [item('a', spinach.id, 'IN_SEASON', 3), item('b', kale.id, 'FINISHED')]),
      ]),
    )

    const list = await cropList()
    expect(within(list).getByText('Bladgrønt')).toBeInTheDocument()
    expect(within(list).getByText('Kål')).toBeInTheDocument()
    expect(within(list).getByRole('listitem', { name: 'Grønkål' })).not.toHaveTextContent('×')
  })
})
