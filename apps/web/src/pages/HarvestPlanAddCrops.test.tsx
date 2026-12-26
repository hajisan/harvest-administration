import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type {
  AddItemsResult,
  HarvestPlan,
  HarvestPlansApi,
  NewHarvestPlanItem,
} from '../harvestplans/harvestPlansApi'
import type { OrganisationApi } from '../organisation/organisationApi'

/** US-HL-07: several crops are chosen and added to the week's harvest plan together. */

/** Wednesday of week 50 in 2026. */
const TODAY = '2026-12-09'

function crop(name: string, categoryId: string): Crop {
  return { id: name, name, categoryId, containerIds: ['crate'], archived: false }
}

const CROPS = [
  crop('Spinat', 'leaves'),
  crop('Rucola', 'leaves'),
  crop('Bladbede', 'leaves'),
  crop('Grønkål', 'cabbages'),
  crop('Rosenkål', 'cabbages'),
  crop('Porre', 'onions'),
]

const CATEGORIES = [
  { id: 'leaves', name: 'Bladgrønt' },
  { id: 'cabbages', name: 'Kål' },
  { id: 'onions', name: 'Løg' },
]

/** Week 50 as the API keeps it. `answer` replaces what adding answers, e.g. a conflict. */
function fakePlans(
  cropsOnPlan: string[] = [],
  answer?: (plan: HarvestPlan) => AddItemsResult | Promise<AddItemsResult>,
) {
  const plan: HarvestPlan = {
    id: 'plan-50',
    isoYear: 2026,
    isoWeek: 50,
    closed: false,
    items: cropsOnPlan.map((cropId) => ({ id: `${cropId}-item`, cropId, status: 'IN_SEASON' })),
  }
  const api: HarvestPlansApi = {
    week: vi.fn(async (isoYear: number, isoWeek: number) => ({
      ok: true as const,
      value: {
        isoYear,
        isoWeek,
        closed: plan.closed,
        previousWeekHasPlan: false,
        ...(isoWeek === 50 ? { plan: { ...plan, items: [...plan.items] } } : {}),
      },
    })),
    create: vi.fn(),
    addItems: vi.fn(async (_planId: string, items: NewHarvestPlanItem[]) => {
      if (answer) return answer(plan)
      const added = items.map((item) => ({ ...item, id: `${item.cropId}-item` }))
      plan.items.push(...added)
      return { ok: true as const, value: added }
    }),
    changeItem: vi.fn(),
    changeItems: vi.fn(),
    orderedCrops: vi.fn(),
    removeItem: vi.fn(),
  }
  return api
}

const authApi: AuthApi = {
  currentUser: vi.fn(async () => ({
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test Gardener',
    email: 'gardener@example.com',
    roles: ['GARDENER' as const],
    mustChangePassword: false,
  })),
  logIn: vi.fn(),
  changePassword: vi.fn(),
  logOut: vi.fn(),
}

const cropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({ ok: true as const, value: CROPS })),
  createCrop: vi.fn(),
  changeCrop: vi.fn(),
  archiveCrop: vi.fn(),
  restoreCrop: vi.fn(),
  listCategories: vi.fn(async () => ({ ok: true as const, value: CATEGORIES })),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  listPlantFamilies: vi.fn(),
  createPlantFamily: vi.fn(),
  renamePlantFamily: vi.fn(),
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [{ id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 }],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

async function openAddCrops(api: HarvestPlansApi) {
  render(
    <MemoryRouter initialEntries={['/hoestliste']}>
      <App
        authApi={authApi}
        cropsApi={cropsApi}
        containersApi={containersApi}
        organisationApi={organisationApi}
        harvestPlansApi={api}
        harvestPlanToday={TODAY}
      />
    </MemoryRouter>,
  )
  // An empty plan has the button both in the header and in the empty state.
  const [add] = await screen.findAllByRole('button', { name: 'Tilføj afgrøder' })
  await userEvent.click(add as HTMLElement)
  return screen.findByRole('region', { name: 'Tilføj afgrøder' })
}

const box = (name: string) => screen.getByRole('checkbox', { name })

async function choose(...names: string[]) {
  for (const name of names) await userEvent.click(box(name))
}

function names(container: HTMLElement) {
  return within(container)
    .queryAllByRole('listitem')
    .map((row) => row.querySelector('.hv-row-title')?.textContent)
}

const overview = () => screen.getByRole('region', { name: 'Valgte afgrøder' })

afterEach(() => vi.unstubAllGlobals())

describe('adding several crops to the harvest plan (US-HL-07)', () => {
  it('AC1: the crops are grouped by category, without those already on the plan', async () => {
    const picker = await openAddCrops(fakePlans(['Rosenkål']))

    expect(
      within(picker)
        .getAllByRole('button', { expanded: true })
        .map((heading) => heading.textContent),
    ).toEqual(['Bladgrønt3', 'Kål1', 'Løg1'])
    expect(names(picker)).toEqual(['Bladbede', 'Rucola', 'Spinat', 'Grønkål', 'Porre'])
  })

  it('AC1: a category can be collapsed and opened, and says how many are chosen in it', async () => {
    const picker = await openAddCrops(fakePlans())
    await choose('Spinat', 'Rucola')

    await userEvent.click(within(picker).getByRole('button', { name: /Bladgrønt/ }))

    const heading = within(picker).getByRole('button', { name: /Bladgrønt/ })
    expect(heading).toHaveAttribute('aria-expanded', 'false')
    expect(heading).toHaveTextContent('2 valgt')
    expect(names(picker)).toEqual(['Grønkål', 'Rosenkål', 'Porre'])

    await userEvent.click(heading)
    expect(box('Spinat')).toBeChecked()
    expect(box('Bladbede')).not.toBeChecked()
  })

  it('AC2: a tap chooses a crop, and another tap removes it', async () => {
    await openAddCrops(fakePlans())

    await choose('Grønkål')
    expect(box('Grønkål')).toBeChecked()
    expect(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' })).toBeInTheDocument()

    await choose('Grønkål')
    expect(box('Grønkål')).not.toBeChecked()
    expect(names(overview())).toEqual([])
  })

  it('AC2: chosen crops stay chosen while searching, also in a collapsed category', async () => {
    const picker = await openAddCrops(fakePlans())
    await choose('Spinat')
    await userEvent.click(within(picker).getByRole('button', { name: /Bladgrønt/ }))
    const search = within(picker).getByRole('searchbox', { name: 'Søg afgrøde' })

    await userEvent.type(search, 'kål')
    expect(names(picker)).toEqual(['Grønkål', 'Rosenkål'])
    await choose('Grønkål')
    expect(names(overview())).toEqual(['Spinat', 'Grønkål'])

    // A match in a collapsed category is shown, and the category is collapsed again afterwards.
    await userEvent.clear(search)
    await userEvent.type(search, 'spi')
    expect(box('Spinat')).toBeChecked()
    await userEvent.clear(search)
    expect(screen.queryByRole('checkbox', { name: 'Spinat' })).not.toBeInTheDocument()
    expect(names(overview())).toEqual(['Spinat', 'Grønkål'])
  })

  it('AC3: the chosen crops are in an overview, where each can be taken out', async () => {
    await openAddCrops(fakePlans(['Rosenkål']))
    expect(overview()).toHaveTextContent('Tryk på de afgrøder, der skal på høstlisten.')

    await choose('Porre', 'Spinat', 'Grønkål')
    expect(overview()).toHaveTextContent('Valgte afgrøder 3')
    expect(names(overview())).toEqual(['Spinat', 'Grønkål', 'Porre'])

    await userEvent.click(screen.getByRole('button', { name: 'Fjern Grønkål fra de valgte' }))
    expect(names(overview())).toEqual(['Spinat', 'Porre'])
    expect(box('Grønkål')).not.toBeChecked()
  })

  it('AC3: on a phone the overview is a sheet, and the number is on the button', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    await openAddCrops(fakePlans())
    expect(screen.queryByRole('button', { name: 'Vis valgte' })).not.toBeInTheDocument()

    await choose('Porre', 'Spinat')
    expect(screen.getByRole('button', { name: 'Tilføj 2 afgrøder' })).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Vis valgte' }))

    const sheet = screen.getByRole('dialog', { name: '2 valgte afgrøder' })
    expect(names(sheet)).toEqual(['Spinat', 'Porre'])
    await userEvent.click(within(sheet).getByRole('button', { name: /Fjern Spinat/ }))
    expect(names(screen.getByRole('dialog', { name: '1 valgt afgrøde' }))).toEqual(['Porre'])
  })

  it('AC4: five chosen crops are sent together, new and without a quantity', async () => {
    const api = fakePlans(['Rosenkål'])
    await openAddCrops(api)
    await choose('Spinat', 'Rucola', 'Bladbede', 'Grønkål', 'Porre')

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 5 afgrøder' }))

    expect(api.addItems).toHaveBeenCalledTimes(1)
    const sent = vi.mocked(api.addItems).mock.calls[0]?.[1] ?? []
    expect(sent.map((item) => item.cropId).sort()).toEqual(
      ['Bladbede', 'Grønkål', 'Porre', 'Rucola', 'Spinat'].sort(),
    )
    expect(sent.every((item) => Object.keys(item).sort().join() === 'cropId,status')).toBe(true)
    expect(sent.every((item) => item.status === 'NEW')).toBe(true)
    expect(
      await screen.findByText('5 afgrøder er tilføjet til høstlisten for uge 50'),
    ).toBeInTheDocument()
    const list = screen.getByRole('region', { name: 'Afgrøder' })
    expect(names(list)).toEqual(['Bladbede', 'Rucola', 'Spinat', 'Grønkål', 'Rosenkål', 'Porre'])
  })

  it('AC4: added crops outside the chosen category are shown', async () => {
    const api = fakePlans(['Rosenkål', 'Porre'])
    await openAddCrops(api)
    await userEvent.click(screen.getByRole('button', { name: 'Annuller' }))
    await userEvent.click(screen.getByRole('combobox', { name: 'Kategori' }))
    await userEvent.click(screen.getByRole('option', { name: /Løg/ }))

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj afgrøder' }))
    await choose('Spinat', 'Rucola')
    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 2 afgrøder' }))

    const list = await screen.findByRole('region', { name: 'Afgrøder' })
    expect(names(list)).toEqual(['Rucola', 'Spinat', 'Rosenkål', 'Porre'])
  })

  it('AC4: without a connection nothing is added, and everything is still chosen', async () => {
    const api = fakePlans([], () => ({ ok: false, reason: 'unavailable', rejected: [] }))
    await openAddCrops(api)
    await choose('Spinat', 'Grønkål')

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 2 afgrøder' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er tilføjet. Der er ingen forbindelse til serveren.',
    )
    expect(names(overview())).toEqual(['Spinat', 'Grønkål'])
    expect(screen.getByRole('button', { name: 'Tilføj 2 afgrøder' })).toBeInTheDocument()
  })

  it('AC4: names the crops that stopped it, and the rest are still chosen and can be added', async () => {
    let attempts = 0
    const api = fakePlans([], (plan) => {
      attempts += 1
      if (attempts > 1) return { ok: true, value: [{ id: 'p', cropId: 'Porre', status: 'NEW' }] }
      // Another gardener added kale, and an administrator archived spinach meanwhile.
      plan.items.push({ id: 'theirs', cropId: 'Grønkål', status: 'NEW' })
      return {
        ok: false,
        reason: 'conflict',
        rejected: [
          { cropId: 'Grønkål', reason: 'ON_PLAN' },
          { cropId: 'Spinat', reason: 'ARCHIVED' },
        ],
      }
    })
    await openAddCrops(api)
    await choose('Spinat', 'Grønkål', 'Porre')

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 3 afgrøder' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er tilføjet. Grønkål står allerede på høstlisten. Spinat er arkiveret. Den anden er stadig valgt.',
    )
    expect(names(overview())).toEqual(['Porre'])
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Grønkål' })).not.toBeInTheDocument(),
    )
    expect(screen.queryByRole('checkbox', { name: 'Spinat' })).not.toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' }))
    expect(
      await screen.findByText('Porre er tilføjet til høstlisten for uge 50'),
    ).toBeInTheDocument()
  })

  it('AC4: a week that closed meanwhile says so and ends adding', async () => {
    const api = fakePlans(['Porre'], (plan) => {
      plan.closed = true
      return { ok: false, reason: 'conflict', rejected: [] }
    })
    await openAddCrops(api)
    await choose('Spinat')

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er tilføjet. Ugen er afsluttet i mellemtiden.',
    )
    expect(await screen.findByText(/Uge 50 er afsluttet og kan ikke ændres/)).toBeInTheDocument()
    expect(screen.queryByRole('region', { name: 'Tilføj afgrøder' })).not.toBeInTheDocument()
  })

  it('a second tap while saving does not add the crops twice', async () => {
    let answer: (result: AddItemsResult) => void = () => {}
    const api = fakePlans([], () => new Promise((resolve) => (answer = resolve)))
    await openAddCrops(api)
    await choose('Spinat')

    await userEvent.dblClick(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' }))
    // What is being saved cannot be changed meanwhile.
    await choose('Porre')
    expect(box('Porre')).not.toBeChecked()

    answer({ ok: true, value: [{ id: 's', cropId: 'Spinat', status: 'NEW' }] })
    expect(await screen.findByRole('region', { name: 'Spinat' })).toBeInTheDocument()
    expect(api.addItems).toHaveBeenCalledTimes(1)
  })

  it('an answer that comes after going to another week leaves that week alone', async () => {
    let answer: (result: AddItemsResult) => void = () => {}
    const api = fakePlans(['Porre'], () => new Promise((resolve) => (answer = resolve)))
    await openAddCrops(api)
    await choose('Spinat')
    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' }))
    await userEvent.click(screen.getByRole('button', { name: 'Vis uge 51' }))
    await screen.findByRole('heading', { name: 'Ingen høstliste for uge 51 endnu' })

    answer({ ok: true, value: [{ id: 's', cropId: 'Spinat', status: 'NEW' }] })

    expect(
      await screen.findByText('Spinat er tilføjet til høstlisten for uge 50'),
    ).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: /for uge 51 endnu/ })).toBeInTheDocument()
  })

  it('without a chosen crop the button says what is missing', async () => {
    const api = fakePlans()
    await openAddCrops(api)

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj afgrøder' }))

    expect(screen.getByText('Vælg mindst én afgrøde.')).toBeInTheDocument()
    expect(api.addItems).not.toHaveBeenCalled()
    await choose('Spinat')
    expect(screen.queryByText('Vælg mindst én afgrøde.')).not.toBeInTheDocument()
  })
})
