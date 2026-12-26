import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type {
  HarvestPlan,
  HarvestPlanItem,
  HarvestPlanItemChange,
  HarvestPlansApi,
  HarvestPlanWeek,
  NewHarvestPlanItem,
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

function crop(id: string, name: string, categoryId = 'leaves', containerIds = ['crate']): Crop {
  return { id, name, categoryId, containerIds, archived: false }
}

const spinach = crop('spinach', 'Spinat', 'leaves', ['crate', 'half-crate'])
const kale = crop('kale', 'Grønkål', 'cabbages')
const dill = crop('dill', 'Dild', 'leaves', [])
const chard = { ...crop('chard', 'Bladbede'), archived: true }
const rocket = crop('rocket', 'Rucola', 'salads')
const lettuce = crop('lettuce', 'Hjertesalat', 'salads')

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
    addItems: vi.fn(async (planId: string, newItems: NewHarvestPlanItem[]) => {
      const added = newItems.map((input) => ({
        id: `${input.cropId}-added`,
        ...withoutEmpty(input),
      }))
      update(planId, (items) => [...items, ...added])
      return { ok: true as const, value: added }
    }),
    changeItem: vi.fn(async (planId: string, itemId: string, change: HarvestPlanItemChange) => {
      const found = [...plans.values()].flatMap((p) => p.items).find((i) => i.id === itemId)
      if (!found) return { ok: false as const, reason: 'not-found' as const }
      const changed = withChange(found, change)
      update(planId, (items) => items.map((i) => (i.id === itemId ? changed : i)))
      return { ok: true as const, value: changed }
    }),
    changeItems: vi.fn(),
    orderedCrops: vi.fn(),
    removeItem: vi.fn(async (planId: string, itemId: string) => {
      update(planId, (items) => items.filter((i) => i.id !== itemId))
      return { ok: true as const, value: null }
    }),
  }

  function update(planId: string, change: (items: HarvestPlanItem[]) => HarvestPlanItem[]) {
    for (const [week, p] of plans) {
      if (p.id === planId) plans.set(week, { ...p, items: change(p.items) })
    }
  }
}

/** As the API saves: what is not sent is not touched, and an empty note removes the note (#175). */
function withChange(item: HarvestPlanItem, change: HarvestPlanItemChange): HarvestPlanItem {
  const changed = { ...item, ...withoutEmpty(change) }
  if (changed.note === '') delete changed.note
  return changed
}

/** As the API answers: missing values are left out. */
function withoutEmpty<T extends object>(input: T): T {
  return Object.fromEntries(Object.entries(input).filter(([, value]) => value !== undefined)) as T
}

function fakeAuthApi(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

const CROPS = [spinach, kale, dill, chard]

function fakeCropsApi(crops: Crop[] = CROPS): CropsApi {
  return {
    listCrops: vi.fn(async () => ({ ok: true as const, value: crops })),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ({
      ok: true as const,
      value: [
        { id: 'leaves', name: 'Bladgrønt' },
        { id: 'cabbages', name: 'Kål' },
        { id: 'salads', name: 'Salater og blade' },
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
    value: [
      { id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 },
      { id: 'half-crate', name: 'Halv kasse', icon: 'LOW_CRATE' as const, tareGrams: 600 },
      { id: 'bag', name: 'Pose', icon: 'BAG' as const, tareGrams: 10 },
    ],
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

function renderPlan(
  api: HarvestPlansApi,
  certNumber: string | undefined = FICTIONAL_CERT_NUMBER,
  crops: Crop[] = CROPS,
) {
  render(
    <MemoryRouter initialEntries={['/hoestliste']}>
      <App
        authApi={fakeAuthApi(gardener)}
        cropsApi={fakeCropsApi(crops)}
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
    expect(api.week).toHaveBeenCalledWith(2026, 51)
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

/** Week 49 with 2 × Kasse of spinach, and week 50 open with spinach and kale. */
function openWeek50() {
  return fakeHarvestPlansApi([
    plan(49, [item('old', spinach.id, 'IN_SEASON', 2)]),
    plan(50, [item('a', spinach.id, 'IN_SEASON', 3), item('b', kale.id, 'NEW', 1)]),
  ])
}

/** Holds the answers to `changeItem` back until the test gives them, in the order they were sent. */
function heldAnswers(api: HarvestPlansApi) {
  const save = api.changeItem
  const answers: (() => void)[] = []
  api.changeItem = vi.fn(
    (...args: Parameters<HarvestPlansApi['changeItem']>) =>
      new Promise<Awaited<ReturnType<HarvestPlansApi['changeItem']>>>((resolve) => {
        answers.push(() => void save(...args).then(resolve))
      }),
  )
  return { answerNext: () => answers.shift()?.(), save }
}

async function openCrop(name: string) {
  await userEvent.click(within(await cropList()).getByRole('button', { name: new RegExp(name) }))
  return screen.findByRole('region', { name })
}

function weekWithANote(note: string) {
  return fakeHarvestPlansApi([plan(50, [{ ...item('a', spinach.id, 'IN_SEASON', 3), note }])])
}

function row(name: string) {
  return within(screen.getByRole('region', { name: 'Afgrøder' })).getByRole('listitem', { name })
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('status and quantity per crop (US-HL-02)', () => {
  it('AC1: choosing a status saves it at once and shows it with its colour', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Sidste gang' }))

    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', { status: 'LAST_TIME' })
    expect(within(detail).getByRole('radio', { name: 'Sidste gang' })).toBeChecked()
    await waitFor(() =>
      expect(within(row('Spinat')).getByText('Sidste gang').closest('.hv-badge')).toHaveClass(
        'hv-badge-warn',
      ),
    )
  })

  it('AC1: offers the five statuses as tiles, with "Sidste" on its tile', async () => {
    renderPlan(openWeek50())
    const detail = await openCrop('Spinat')

    const tiles = within(detail).getByRole('radiogroup', { name: 'Status i uge 50' })
    expect(
      within(tiles)
        .getAllByRole('radio')
        .map((tile) => tile.textContent),
    ).toEqual(['Ny', 'I sæson', 'Sidste', 'Pause', 'Slut'])
  })

  it('AC2: a finished crop stays on the list for the week, marked "Slut"', async () => {
    renderPlan(openWeek50())
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Slut' }))

    await waitFor(() =>
      expect(within(row('Spinat')).getByText('Slut').closest('.hv-badge')).toHaveClass(
        'hv-badge-danger',
      ),
    )
    expect(row('Spinat')).not.toHaveTextContent('×')
  })

  it('AC4: only the containers linked to the crop can be chosen', async () => {
    const api = openWeek50()
    renderPlan(api)

    const kaleDetail = await openCrop('Grønkål')
    expect(
      within(kaleDetail)
        .getAllByRole('radio', { name: /kasse|Pose/i })
        .map((radio) => radio.textContent),
    ).toEqual(['KasseTara 900 g'])

    const spinachDetail = await openCrop('Spinat')
    const containers = within(spinachDetail).getByRole('radiogroup', { name: 'Beholder' })
    expect(within(containers).getAllByRole('radio')).toHaveLength(2)
    expect(within(containers).queryByRole('radio', { name: /Pose/ })).not.toBeInTheDocument()

    await userEvent.click(within(containers).getByRole('radio', { name: /Halv kasse/ }))

    expect(api.changeItem).toHaveBeenLastCalledWith('plan-50', 'a', {
      containerCount: 3,
      containerId: 'half-crate',
    })
    await waitFor(() => expect(row('Spinat')).toHaveTextContent('3 × halv kasse'))
  })

  it('AC4: the number of containers is set with the stepper and saved after a short pause', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    const quantity = within(detail).getByRole('group', { name: 'Antal × kasse' })
    await userEvent.click(within(quantity).getByRole('button', { name: 'Flere' }))
    await userEvent.click(within(quantity).getByRole('button', { name: 'Flere' }))

    expect(within(quantity).getByText('5')).toBeInTheDocument()
    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(1))
    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', {
      containerCount: 5,
      containerId: 'crate',
    })
    expect(row('Spinat')).toHaveTextContent('5 × kasse')
  })

  it('shows last week’s quantity under the label', async () => {
    renderPlan(openWeek50())

    const spinachDetail = await openCrop('Spinat')
    expect(await within(spinachDetail).findByText('Uge 49: 2 × kasse')).toBeInTheDocument()
    const kaleDetail = await openCrop('Grønkål')
    expect(within(kaleDetail).getByText('Uge 49: –')).toBeInTheDocument()
  })

  it('says that a crop without containers gets them from an administrator', async () => {
    renderPlan(fakeHarvestPlansApi([plan(50, [item('d', dill.id, 'PAUSE')])]))

    const detail = await openCrop('Dild')

    expect(
      within(detail).getByText(
        'Afgrøden har ingen beholdere. En administrator knytter dem til under Indstillinger, Afgrøder.',
      ),
    ).toBeInTheDocument()
    expect(within(detail).queryByRole('radiogroup', { name: 'Beholder' })).not.toBeInTheDocument()
  })

  it('AC6: a note to the kitchens is saved with "Gem note"', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Tilføj note til køkkenet' }))
    await userEvent.type(within(detail).getByLabelText('Note til køkkenet'), 'Kun små blade')
    await userEvent.click(within(detail).getByRole('button', { name: 'Gem note' }))

    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', { note: 'Kun små blade' })
    expect(within(detail).getByText('Kun små blade')).toBeInTheDocument()
    expect(within(detail).getByRole('button', { name: 'Ret note' })).toBeInTheDocument()
  })

  it('a change that is not saved goes back and says why', async () => {
    const api = openWeek50()
    api.changeItem = vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const }))
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Pause' }))

    expect(
      await screen.findByText(
        'Ændringen er ikke gemt. Der er ingen forbindelse til serveren. Prøv igen.',
      ),
    ).toBeInTheDocument()
    expect(within(detail).getByRole('radio', { name: 'I sæson' })).toBeChecked()
  })

  it('a failed save drops the changes made after it, so they do not overwrite it', async () => {
    const api = openWeek50()
    let failFirst: (value: { ok: false; reason: 'unavailable' }) => void = () => {}
    const first = new Promise<{ ok: false; reason: 'unavailable' }>((resolve) => {
      failFirst = resolve
    })
    const original = api.changeItem
    api.changeItem = vi.fn(async (...args: Parameters<HarvestPlansApi['changeItem']>) =>
      vi.mocked(api.changeItem).mock.calls.length === 1 ? first : original(...args),
    )
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Pause' }))
    await userEvent.click(within(detail).getByRole('radio', { name: /Halv kasse/ }))
    failFirst({ ok: false, reason: 'unavailable' })

    expect(await screen.findByText(/Ændringen er ikke gemt/)).toBeInTheDocument()
    expect(within(detail).getByRole('radio', { name: 'I sæson' })).toBeChecked()
    expect(within(detail).getByRole('radio', { name: /^Kasse/ })).toBeChecked()
    expect(api.changeItem).toHaveBeenCalledTimes(1)
    expect(row('Spinat')).toHaveTextContent('3 × kasse')
  })

  it('#175: a quantity from an old screen keeps the pause another gardener has set', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')
    await api.changeItem('plan-50', 'a', { status: 'PAUSE' })

    await userEvent.click(within(detail).getByRole('button', { name: 'Flere' }))

    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(2))
    const now = await api.week(2026, 50)
    expect(now.ok && now.value.plan?.items[0]).toMatchObject({ status: 'PAUSE', containerCount: 4 })
  })

  it('#175: a status chosen while a number waits sends both at once, and neither is lost', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Flere' }))
    await userEvent.click(within(detail).getByRole('radio', { name: 'Sidste gang' }))

    // Well within the stepper's pause of 500 ms, so the status took the number with it.
    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(1), { timeout: 200 })
    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', {
      status: 'LAST_TIME',
      containerCount: 4,
      containerId: 'crate',
    })
    await waitFor(() => expect(row('Spinat')).toHaveTextContent('4 × kasse'))
    await new Promise((resolve) => setTimeout(resolve, 600))
    expect(api.changeItem).toHaveBeenCalledTimes(1)
  })

  it('#175: the answer shows another gardener’s change, but not over a number that still waits', async () => {
    const api = openWeek50()
    const { answerNext, save } = heldAnswers(api)
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Pause' }))
    await save('plan-50', 'a', {
      containerCount: 9,
      containerId: 'half-crate',
      note: 'Fra en kollega',
    })
    await userEvent.click(within(detail).getByRole('button', { name: 'Flere' }))
    answerNext()

    expect(await within(detail).findByText('Fra en kollega')).toBeInTheDocument()
    expect(within(detail).getByRole('radio', { name: 'Pause' })).toBeChecked()
    const quantity = within(detail).getByRole('group', { name: 'Antal × kasse' })
    expect(within(quantity).getByText('4')).toBeInTheDocument()

    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(2))
    expect(api.changeItem).toHaveBeenLastCalledWith('plan-50', 'a', {
      containerCount: 4,
      containerId: 'crate',
    })
  })

  it('#175: the answer does not undo a change that is sent but not answered', async () => {
    const api = openWeek50()
    const { answerNext } = heldAnswers(api)
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: /Halv kasse/ }))
    await userEvent.click(within(detail).getByRole('radio', { name: 'Slut' }))
    answerNext()

    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(2))
    expect(api.changeItem).toHaveBeenLastCalledWith('plan-50', 'a', { status: 'FINISHED' })
    expect(within(detail).getByRole('radio', { name: 'Slut' })).toBeChecked()
    expect(within(detail).getByRole('radio', { name: /Halv kasse/ })).toBeChecked()
    answerNext()
    await waitFor(() => expect(within(row('Spinat')).getByText('Slut')).toBeInTheDocument())
  })

  it('#175: emptying the note removes it, and nothing else is sent', async () => {
    const api = weekWithANote('Vores note')
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Ret note' }))
    await userEvent.clear(within(detail).getByLabelText('Note til køkkenet'))
    await userEvent.click(within(detail).getByRole('button', { name: 'Gem note' }))

    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', { note: '' })
    expect(
      await within(detail).findByRole('button', { name: 'Tilføj note til køkkenet' }),
    ).toBeInTheDocument()
  })

  it('#175: "Gem note" without edits keeps the note another gardener wrote meanwhile', async () => {
    const api = weekWithANote('x')
    const { answerNext, save } = heldAnswers(api)
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Pause' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Ret note' }))
    await save('plan-50', 'a', { note: 'y' })
    answerNext()
    // The answer to the status has reached the screen, and it holds the note "y".
    await waitFor(() => expect(within(row('Spinat')).getByText('Pause')).toBeInTheDocument())
    expect(within(detail).getByLabelText('Note til køkkenet')).toHaveValue('x')
    await userEvent.click(within(detail).getByRole('button', { name: 'Gem note' }))

    expect(within(detail).getByText('y')).toBeInTheDocument()
    expect(api.changeItem).toHaveBeenCalledTimes(1)
    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'a', { status: 'PAUSE' })
  })

  it('#175: a number that was never sent is not shown when removing the crop is refused', async () => {
    const api = openWeek50()
    api.removeItem = vi.fn(async () => ({ ok: false as const, reason: 'has-orders' as const }))
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern fra høstlisten' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Flere' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern spinat' }))

    await screen.findByText('Afgrøden har bestillinger. Sæt den på Slut i stedet.')
    expect(api.changeItem).not.toHaveBeenCalled()
    const quantity = within(detail).getByRole('group', { name: 'Antal × kasse' })
    expect(within(quantity).getByText('3')).toBeInTheDocument()
  })

  it('AC7: a second tap on "Fjern" does not remove the crop twice', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern fra høstlisten' }))
    const confirm = within(detail).getByRole('button', { name: 'Fjern spinat' })
    await userEvent.dblClick(confirm)

    expect(
      await screen.findByText('Spinat er fjernet fra høstlisten for uge 50'),
    ).toBeInTheDocument()
    expect(api.removeItem).toHaveBeenCalledTimes(1)
  })

  it('AC7: adding a crop that is not archived and not on the plan, then its status and quantity', async () => {
    const api = fakeHarvestPlansApi([plan(50, [item('a', spinach.id, 'IN_SEASON', 3)])])
    renderPlan(api)
    await cropList()

    await userEvent.click(screen.getByRole('button', { name: 'Tilføj afgrøder' }))
    const chooser = await screen.findByRole('region', { name: 'Tilføj afgrøder' })
    const candidates = within(chooser).getByRole('list', { name: 'Afgrøder, der kan tilføjes' })
    expect(
      within(candidates)
        .getAllByRole('listitem')
        .map((candidate) => candidate.getAttribute('aria-labelledby') && candidate.textContent),
    ).toEqual(['Dild–', 'Grønkål–'])
    await userEvent.click(within(candidates).getByRole('checkbox', { name: 'Grønkål' }))
    await userEvent.click(screen.getByRole('button', { name: 'Tilføj 1 afgrøde' }))

    // Three taps, and the kitchens see no quantity the gardener has not set (US-HL-07).
    expect(api.addItems).toHaveBeenCalledWith('plan-50', [{ cropId: 'kale', status: 'NEW' }])
    expect(
      await screen.findByText('Grønkål er tilføjet til høstlisten for uge 50'),
    ).toBeInTheDocument()
    const detail = await screen.findByRole('region', { name: 'Grønkål' })
    expect(row('Grønkål')).toHaveTextContent('–')
    expect(row('Grønkål')).not.toHaveTextContent('×')

    // Its only container is ready to choose, but nothing is saved until it is tapped.
    expect(within(detail).getByRole('radio', { name: /^Kasse/ })).not.toBeChecked()
    expect(within(detail).queryByRole('button', { name: 'Flere' })).not.toBeInTheDocument()
    expect(api.changeItem).not.toHaveBeenCalled()

    await userEvent.click(within(detail).getByRole('radio', { name: 'I sæson' }))
    await userEvent.click(within(detail).getByRole('radio', { name: /^Kasse/ }))

    await waitFor(() =>
      expect(api.changeItem).toHaveBeenLastCalledWith('plan-50', 'kale-added', {
        containerId: 'crate',
        containerCount: 1,
      }),
    )
    await waitFor(() => expect(row('Grønkål')).toHaveTextContent('1 × kasse'))
  })

  it('AC7: removing a crop takes it off the list after a confirmation', async () => {
    const api = openWeek50()
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern fra høstlisten' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern spinat' }))

    expect(api.removeItem).toHaveBeenCalledWith('plan-50', 'a')
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Spinat er fjernet fra høstlisten for uge 50',
    )
    expect(
      within(screen.getByRole('region', { name: 'Afgrøder' })).queryByRole('listitem', {
        name: 'Spinat',
      }),
    ).not.toBeInTheDocument()
  })

  it('US-BE-01: a crop the kitchens have ordered is not removed, and the gardener sets it to Slut instead', async () => {
    const api = openWeek50()
    api.removeItem = vi.fn(async () => ({ ok: false as const, reason: 'has-orders' as const }))
    renderPlan(api)
    const detail = await openCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern fra høstlisten' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Fjern spinat' }))

    expect(
      await screen.findByText('Afgrøden har bestillinger. Sæt den på Slut i stedet.'),
    ).toBeInTheDocument()
    expect(row('Spinat')).toBeInTheDocument()
  })

  it('AC8: a closed week shows the lock banner without edit controls', async () => {
    const api = fakeHarvestPlansApi([plan(49, [item('a', spinach.id, 'IN_SEASON', 3)])])
    renderPlan(api)

    await goToWeek('Vis uge 49')
    expect(await screen.findByText(/Uge 49 er afsluttet og kan ikke ændres/)).toBeInTheDocument()
    const detail = await openCrop('Spinat')

    expect(screen.queryByRole('button', { name: 'Tilføj afgrøder' })).not.toBeInTheDocument()
    expect(within(detail).queryByRole('radio')).not.toBeInTheDocument()
    expect(within(detail).queryByRole('button')).not.toBeInTheDocument()
    expect(api.changeItem).not.toHaveBeenCalled()
  })
})

describe('the week on a phone', () => {
  it('puts the week arrows in the row under the header, with the weeks they go to', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    const api = openWeek50()
    renderPlan(api)
    await cropList()

    const back = screen.getByRole('button', { name: 'Vis uge 49' })
    const forward = screen.getByRole('button', { name: 'Vis uge 51' })
    expect(back).toHaveTextContent('Uge 49')
    expect(forward).toHaveTextContent('Uge 51')
    expect(back.closest('.hv-pagehead-row')).not.toBeNull()
    expect(forward.closest('.hv-pagehead-row-end')).not.toBeNull()
    expect(
      screen.getByRole('button', { name: 'Tilføj afgrøder' }).closest('.hv-pagehead'),
    ).not.toBeNull()

    await userEvent.click(forward)
    expect(api.week).toHaveBeenCalledWith(2026, 51)
  })
})

/** Week 50 with crops in three categories, for walking the field one section at a time. */
function fieldWeek50() {
  return fakeHarvestPlansApi([
    plan(49, [item('old-rocket', rocket.id, 'IN_SEASON', 1)]),
    plan(50, [
      item('a', spinach.id, 'IN_SEASON', 3),
      item('b', kale.id, 'NEW', 1),
      item('c', rocket.id, 'IN_SEASON', 2),
      item('d', lettuce.id, 'LAST_TIME', 4),
    ]),
    plan(51, [item('e', kale.id, 'IN_SEASON', 1), item('f', spinach.id, 'IN_SEASON', 2)]),
  ])
}

/** The plan with the salads, which only these tests use. */
function renderField(api: HarvestPlansApi) {
  renderPlan(api, FICTIONAL_CERT_NUMBER, [...CROPS, rocket, lettuce])
}

function categoryFilter() {
  return screen.getByRole('combobox', { name: 'Kategori' })
}

function shownCrops() {
  return within(screen.getByRole('region', { name: 'Afgrøder' }))
    .queryAllByRole('listitem')
    .map((listItem) => listItem.querySelector('.hv-row-title')?.textContent)
}

function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

describe('walk the field by category on a phone (US-HL-03)', () => {
  it('AC1: choosing "Salater og blade" on a phone shows only those crops', async () => {
    onPhone()
    renderField(fieldWeek50())
    await cropList()

    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')

    expect(shownCrops()).toEqual(['Hjertesalat', 'Rucola'])
    expect(screen.getByText('Salater og blade', { selector: '.hv-menu-btn span' })).toBeVisible()
  })

  it('AC1: offers all categories and those on the week’s plan, with the number of crops', async () => {
    renderField(fieldWeek50())
    await cropList()

    expect(
      within(categoryFilter())
        .getAllByRole('option')
        .map((option) => option.textContent),
    ).toEqual(['Alle kategorier', 'Bladgrønt (1)', 'Kål (1)', 'Salater og blade (2)'])
    expect(screen.getByText('Alle', { selector: '.hv-menu-btn span' })).toBeInTheDocument()
  })

  it('AC1: a crop in the chosen category can be edited on a phone', async () => {
    onPhone()
    const api = fieldWeek50()
    renderField(api)
    await cropList()
    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')

    const detail = await openCrop('Rucola')
    await userEvent.click(within(detail).getByRole('radio', { name: 'Pause' }))

    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'c', { status: 'PAUSE' })
  })

  it('AC1: going back from a crop on a phone keeps the chosen category', async () => {
    onPhone()
    renderField(fieldWeek50())
    await cropList()
    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')

    await openCrop('Rucola')
    await userEvent.click(screen.getByRole('button', { name: 'Alle afgrøder' }))

    expect(categoryFilter()).toHaveValue('salads')
    expect(shownCrops()).toEqual(['Hjertesalat', 'Rucola'])
  })

  it('AC2: switching category sends the stepper’s waiting change at once', async () => {
    const api = fieldWeek50()
    renderField(api)
    const detail = await openCrop('Rucola')

    const quantity = within(detail).getByRole('group', { name: 'Antal × kasse' })
    await userEvent.click(within(quantity).getByRole('button', { name: 'Flere' }))
    await userEvent.selectOptions(categoryFilter(), 'Kål (1)')

    // Well within the stepper's pause of 500 ms, so only switching category can have sent it.
    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(1), { timeout: 200 })
    expect(api.changeItem).toHaveBeenCalledWith('plan-50', 'c', {
      containerCount: 3,
      containerId: 'crate',
    })
    expect(screen.queryByRole('region', { name: 'Rucola' })).not.toBeInTheDocument()
  })

  it('AC2: a change is saved before switching category and shown when switching back', async () => {
    const api = fieldWeek50()
    renderField(api)
    await cropList()
    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')
    const detail = await openCrop('Hjertesalat')

    await userEvent.click(within(detail).getByRole('radio', { name: 'Slut' }))
    await waitFor(() => expect(api.changeItem).toHaveBeenCalledTimes(1))
    await userEvent.selectOptions(categoryFilter(), 'Kål (1)')
    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')

    expect(within(row('Hjertesalat')).getByText('Slut')).toBeInTheDocument()
  })

  it('keeps the crop open when switching to its own category', async () => {
    renderField(fieldWeek50())
    await openCrop('Rucola')

    await userEvent.selectOptions(categoryFilter(), 'Salater og blade (2)')

    expect(screen.getByRole('region', { name: 'Rucola' })).toBeInTheDocument()
  })

  it('keeps the category in the next week, and shows all when that week has none in it', async () => {
    renderField(fieldWeek50())
    await cropList()
    await userEvent.selectOptions(categoryFilter(), 'Kål (1)')

    await goToWeek('Vis uge 51')
    await waitFor(() => expect(shownCrops()).toEqual(['Grønkål']))
    expect(categoryFilter()).toHaveValue('cabbages')

    await goToWeek('Vis uge 50')
    await userEvent.selectOptions(
      await screen.findByRole('combobox', { name: 'Kategori' }),
      'Salater og blade (2)',
    )
    await goToWeek('Vis uge 51')
    await waitFor(() => expect(shownCrops()).toEqual(['Spinat', 'Grønkål']))
    expect(categoryFilter()).toHaveValue('')
  })
})
