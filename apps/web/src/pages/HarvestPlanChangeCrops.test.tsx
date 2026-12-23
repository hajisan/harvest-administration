import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type {
  ChangeItemsResult,
  HarvestPlan,
  HarvestPlanItem,
  HarvestPlansApi,
} from '../harvestplans/harvestPlansApi'
import type { OrganisationApi } from '../organisation/organisationApi'

/** US-HL-04: a status or a quantity is set on several crops of the week's plan together. */

/** Wednesday of week 50 in 2026. */
const TODAY = '2026-12-09'

function crop(name: string, categoryId: string, ...containerIds: string[]): Crop {
  return { id: name, name, categoryId, containerIds, archived: false }
}

const CROPS = [
  crop('Spinat', 'leaves', 'crate', 'tub'),
  crop('Rucola', 'leaves', 'crate', 'tub'),
  crop('Dild', 'leaves', 'tub'),
  crop('Grønkål', 'cabbages', 'crate'),
  crop('Rosenkål', 'cabbages', 'crate'),
  crop('Porre', 'onions'),
]

const CATEGORIES = [
  { id: 'leaves', name: 'Bladgrønt' },
  { id: 'cabbages', name: 'Kål' },
  { id: 'onions', name: 'Løg' },
]

interface Fake {
  /** Replaces what changing answers, e.g. a conflict. */
  answer?(plan: HarvestPlan): ChangeItemsResult | Promise<ChangeItemsResult>
  ordered?: string[] | 'unavailable'
  closed?: boolean
}

/** Week 50 with every crop in season, 2 × crate and a note, and week 51 with one crop. */
function fakePlans({ answer, ordered = [], closed = false }: Fake = {}) {
  const item = ({ id }: Crop): HarvestPlanItem => ({
    id: `${id}-item`,
    cropId: id,
    status: 'IN_SEASON',
    containerCount: 2,
    containerId: 'crate',
    note: 'Vores note',
  })
  const plan: HarvestPlan = {
    id: 'plan-50',
    isoYear: 2026,
    isoWeek: 50,
    closed,
    // Dill has no quantity, so the crate is not its current container.
    items: CROPS.map((c) =>
      c.id === 'Dild' || c.id === 'Porre'
        ? { id: `${c.id}-item`, cropId: c.id, status: 'IN_SEASON' as const }
        : item(c),
    ),
  }
  const next: HarvestPlan = { ...plan, id: 'plan-51', isoWeek: 51, items: [item(CROPS[0]!)] }
  const api: HarvestPlansApi = {
    week: vi.fn(async (isoYear: number, isoWeek: number) => ({
      ok: true as const,
      value: {
        isoYear,
        isoWeek,
        closed: isoWeek === 50 && plan.closed,
        previousWeekHasPlan: false,
        ...(isoWeek === 50 ? { plan: { ...plan, items: [...plan.items] } } : {}),
        ...(isoWeek === 51 ? { plan: next } : {}),
      },
    })),
    create: vi.fn(),
    addItems: vi.fn(),
    changeItem: vi.fn(),
    changeItems: vi.fn(async (_planId, cropIds, change) => {
      if (answer) return answer(plan)
      plan.items = plan.items.map((i) => (cropIds.includes(i.cropId) ? { ...i, ...change } : i))
      const changed = plan.items.filter((i) => cropIds.includes(i.cropId))
      return { ok: true as const, value: { changed, notChangedCropIds: [] } }
    }),
    orderedCrops: vi.fn(async () =>
      ordered === 'unavailable'
        ? { ok: false as const, reason: 'unavailable' as const }
        : { ok: true as const, value: ordered },
    ),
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
    value: [
      { id: 'crate', name: 'Kasse', icon: 'CRATE' as const, tareGrams: 900 },
      { id: 'tub', name: 'Pose', icon: 'BAG' as const, tareGrams: 10 },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

async function openPlan(api: HarvestPlansApi) {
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
  return screen.findByRole('region', { name: 'Afgrøder' })
}

async function chooseSeveral(api: HarvestPlansApi, ...names: string[]) {
  await openPlan(api)
  await tap('Vælg flere')
  for (const name of names) await userEvent.click(box(name))
}

const tap = (name: string | RegExp) => userEvent.click(screen.getByRole('button', { name }))
const pick = (name: string | RegExp) => userEvent.click(screen.getByRole('radio', { name }))
const box = (name: string) => screen.getByRole('checkbox', { name })
const picker = () => screen.getByRole('region', { name: 'Vælg afgrøder' })
const panel = () => screen.getByRole('region', { name: 'Ret valgte afgrøder' })
const row = (name: string) => screen.getByRole('listitem', { name })
const button = (name: string) => screen.getByRole('button', { name })

function onAPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

beforeEach(() => {
  vi.stubGlobal('scrollTo', vi.fn())
})

afterEach(() => vi.unstubAllGlobals())

describe('choosing several crops on the plan (US-HL-04)', () => {
  it('a tap opens one crop, until «Vælg flere» is tapped', async () => {
    const list = await openPlan(fakePlans())
    await userEvent.click(within(list).getByRole('button', { name: /Spinat/ }))
    expect(screen.getByRole('region', { name: 'Spinat' })).toBeInTheDocument()

    await tap('Vælg flere')
    expect(screen.queryByRole('region', { name: 'Spinat' })).not.toBeInTheDocument()
    await userEvent.click(box('Spinat'))
    expect(box('Spinat')).toBeChecked()
    expect(panel()).toHaveTextContent('1 afgrøde valgt')

    await tap('Annuller')
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
    await userEvent.click(within(row('Spinat')).getByRole('button'))
    expect(screen.getByRole('region', { name: 'Spinat' })).toBeInTheDocument()
  })

  it('what was chosen is not chosen the next time', async () => {
    await chooseSeveral(fakePlans(), 'Spinat')
    await tap('Annuller')
    await tap('Vælg flere')

    expect(box('Spinat')).not.toBeChecked()
  })

  it('each row shows the status and quantity the crop has now', async () => {
    await chooseSeveral(fakePlans())

    expect(row('Spinat')).toHaveTextContent('I sæson')
    expect(row('Spinat')).toHaveTextContent('2 × kasse')
  })

  it('«Vælg alle» chooses a category, and becomes «Fravælg alle»', async () => {
    await chooseSeveral(fakePlans(), 'Spinat')
    expect(picker()).toHaveTextContent('1 af 3 valgt')

    await tap('Vælg alle i Bladgrønt')
    expect(panel()).toHaveTextContent('3 afgrøder valgt')
    expect(picker()).toHaveTextContent('3 af 3 valgt')
    expect(box('Grønkål')).not.toBeChecked()

    await tap('Fravælg alle i Bladgrønt')
    expect(panel()).toHaveTextContent('Ingen afgrøder valgt')
  })

  it('«Vælg alle» does not collapse the category, and works while it is collapsed', async () => {
    await chooseSeveral(fakePlans())
    await tap('Vælg alle i Kål')
    expect(box('Grønkål')).toBeChecked()

    await userEvent.click(screen.getByRole('button', { name: /^Kål/ }))
    expect(screen.queryByRole('checkbox', { name: 'Grønkål' })).not.toBeInTheDocument()
    await tap('Fravælg alle i Kål')
    expect(panel()).toHaveTextContent('Ingen afgrøder valgt')
  })

  it('while searching, «Vælg alle» is for the crops that are shown', async () => {
    await chooseSeveral(fakePlans())
    await userEvent.type(screen.getByRole('searchbox', { name: 'Søg afgrøde' }), 'rosen')
    await tap('Vælg alle i Kål')

    expect(panel()).toHaveTextContent('1 afgrøde valgt')
    expect(picker()).toHaveTextContent('1 af 2 valgt')
  })

  it('opens only the category the list is narrowed to', async () => {
    await openPlan(fakePlans())
    await userEvent.selectOptions(screen.getByRole('combobox', { name: 'Kategori' }), 'cabbages')
    await tap('Vælg flere')

    expect(screen.getAllByRole('checkbox').map((c) => c.getAttribute('aria-label'))).toEqual([
      'Grønkål',
      'Rosenkål',
    ])
    expect(button('Vælg alle i Løg')).toBeInTheDocument()
  })

  it('«Vis valgte» lists the chosen crops, and each can be taken out', async () => {
    await chooseSeveral(fakePlans(), 'Spinat', 'Grønkål')
    await tap('Vis valgte')
    const sheet = screen.getByRole('dialog', { name: '2 valgte afgrøder' })
    await userEvent.click(within(sheet).getByRole('button', { name: /Fjern Spinat/ }))

    expect(panel()).toHaveTextContent('1 afgrøde valgt')
  })

  it('a closed week has no «Vælg flere»', async () => {
    await openPlan(fakePlans({ closed: true }))

    expect(screen.queryByRole('button', { name: 'Vælg flere' })).not.toBeInTheDocument()
  })
})

describe('setting a status on several crops (US-HL-04)', () => {
  it('AC1: five chosen crops are set on pause, and only the status is sent', async () => {
    const api = fakePlans()
    await chooseSeveral(api, 'Spinat', 'Rucola', 'Dild', 'Grønkål', 'Rosenkål')
    await pick('Pause')
    expect(api.changeItems).not.toHaveBeenCalled()

    await tap('Sæt 5 afgrøder på pause')

    expect(await screen.findByText('5 afgrøder er sat på pause')).toBeInTheDocument()
    expect(api.changeItems).toHaveBeenCalledTimes(1)
    const [planId, cropIds, change] = vi.mocked(api.changeItems).mock.calls[0]!
    expect(planId).toBe('plan-50')
    expect([...cropIds].sort()).toEqual(['Dild', 'Grønkål', 'Rosenkål', 'Rucola', 'Spinat'])
    expect(change).toEqual({ status: 'PAUSE' })
    for (const name of cropIds) expect(row(name)).toHaveTextContent('Pause')
    expect(row('Porre')).toHaveTextContent('I sæson')
    // The mode has ended, so a tap opens one crop again.
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('the button says what is missing', async () => {
    const api = fakePlans()
    await chooseSeveral(api)
    await tap('Sæt status')
    expect(screen.getByText('Vælg mindst én afgrøde.')).toBeInTheDocument()

    await userEvent.click(box('Spinat'))
    await tap('Sæt status')
    expect(screen.getByText('Vælg en status.')).toBeInTheDocument()
    expect(api.changeItems).not.toHaveBeenCalled()
  })

  it('a second tap while saving sends it once, and nothing can be changed meanwhile', async () => {
    let answer: (result: ChangeItemsResult) => void = () => {}
    const api = fakePlans({ answer: () => new Promise((resolve) => (answer = resolve)) })
    await chooseSeveral(api, 'Spinat')
    await pick('Pause')
    await userEvent.dblClick(button('Sæt 1 afgrøde på pause'))
    await userEvent.click(box('Porre'))
    expect(box('Porre')).not.toBeChecked()

    answer({
      ok: true,
      value: {
        changed: [{ id: 'Spinat-item', cropId: 'Spinat', status: 'PAUSE' }],
        notChangedCropIds: [],
      },
    })
    expect(await screen.findByText('Spinat er sat på pause')).toBeInTheDocument()
    expect(api.changeItems).toHaveBeenCalledTimes(1)
  })

  it('waits for a change to one crop that is still on its way', async () => {
    const api = fakePlans()
    let answerOne: (() => void) | undefined
    vi.mocked(api.changeItem).mockImplementation(
      (_plan, id, change) =>
        new Promise((resolve) => {
          answerOne = () =>
            resolve({ ok: true, value: { id, cropId: 'Spinat', status: 'IN_SEASON', ...change } })
        }),
    )
    const list = await openPlan(api)
    await userEvent.click(within(list).getByRole('button', { name: /Spinat/ }))
    // The stepper waits a moment before it sends. Leaving the crop sends it at once.
    await tap('Flere')
    await tap('Vælg flere')
    await userEvent.click(box('Spinat'))
    await pick('Pause')
    await tap('Sæt 1 afgrøde på pause')
    await waitFor(() => expect(answerOne).toBeDefined())
    expect(api.changeItems).not.toHaveBeenCalled()

    answerOne?.()
    await waitFor(() => expect(api.changeItems).toHaveBeenCalledTimes(1))
  })
})

describe('setting a quantity on several crops (US-HL-04)', () => {
  it('AC2: all get it, except a crop that cannot use the container, which is named', async () => {
    const api = fakePlans()
    await chooseSeveral(api, 'Spinat', 'Dild', 'Grønkål')
    await tap('Mængde')
    expect(screen.getByRole('radio', { name: /^Kasse/ })).toHaveTextContent('2 af 3 afgrøder')
    await pick(/^Kasse/)
    await tap('Flere')
    await tap('Flere')

    expect(panel()).toHaveTextContent('1 af de valgte kan ikke bruge kasse og ændres ikke: dild.')
    await tap('Sæt 2 afgrøder til 3 × kasse')

    expect(await screen.findByText('2 afgrøder er sat til 3 × kasse')).toBeInTheDocument()
    expect(screen.getByText('Dild kan ikke bruge kasse og er ikke ændret.')).toBeInTheDocument()
    const [, cropIds, change] = vi.mocked(api.changeItems).mock.calls[0]!
    expect(cropIds).toEqual(['Grønkål', 'Spinat'])
    expect(change).toEqual({ containerCount: 3, containerId: 'crate' })
    expect(row('Spinat')).toHaveTextContent('3 × kasse')
    expect(row('Dild')).not.toHaveTextContent('kasse')

    // The text is over the list, which may be scrolled far down.
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    // It is named until the next thing the gardener does.
    await userEvent.click(within(row('Dild')).getByRole('button'))
    expect(screen.queryByText(/er ikke ændret/)).not.toBeInTheDocument()
  })

  it('AC2: a container unlinked after the page was opened is named from the answer', async () => {
    const api = fakePlans({
      answer: () => ({
        ok: true,
        value: {
          changed: [
            {
              id: 'Spinat-item',
              cropId: 'Spinat',
              status: 'IN_SEASON',
              containerCount: 1,
              containerId: 'tub',
            },
          ],
          notChangedCropIds: ['Rucola'],
        },
      }),
    })
    await chooseSeveral(api, 'Spinat', 'Rucola', 'Grønkål')
    await tap('Mængde')
    await pick(/^Pose/)
    await tap('Sæt 2 afgrøder til 1 × pose')

    expect(await screen.findByText('Spinat er sat til 1 × pose')).toBeInTheDocument()
    expect(
      screen.getByText('Grønkål og rucola kan ikke bruge pose og er ikke ændret.'),
    ).toBeInTheDocument()
  })

  it('AC2: when the API could not change any, the view stays open and says why', async () => {
    const api = fakePlans({
      answer: () => ({ ok: true, value: { changed: [], notChangedCropIds: ['Rucola'] } }),
    })
    await chooseSeveral(api, 'Rucola')
    await tap('Mængde')
    await pick(/^Pose/)
    await tap('Sæt 1 afgrøde til 1 × pose')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er ændret. Ingen af dem kan bruge pose længere.',
    )
    expect(box('Rucola')).toBeChecked()
    expect(screen.getByRole('radio', { name: /^Pose/ })).toHaveTextContent('0 af 1 afgrøde')
  })

  it('AC2: nothing can be saved when none of the chosen can use the container', async () => {
    const api = fakePlans()
    await chooseSeveral(api, 'Spinat', 'Grønkål')
    await tap('Mængde')
    await pick(/^Pose/)
    await userEvent.click(box('Spinat'))

    expect(panel()).toHaveTextContent(
      'Ingen af de valgte afgrøder kan bruge pose, så mængden kan ikke gemmes. Vælg en anden beholder.',
    )
    await tap('Sæt mængde')
    expect(api.changeItems).not.toHaveBeenCalled()
  })

  it('AC2: crops without containers cannot get a quantity', async () => {
    const api = fakePlans()
    await chooseSeveral(api, 'Porre')
    await tap('Mængde')

    expect(panel()).toHaveTextContent('Ingen af de valgte afgrøder har beholdere')
    await tap('Sæt mængde')
    expect(screen.getByText('Mængden kan ikke gemmes uden en beholder.')).toBeInTheDocument()
    expect(api.changeItems).not.toHaveBeenCalled()
  })
})

describe('chosen crops that are ordered (US-HL-04)', () => {
  it('are counted and named, with what happens to the orders', async () => {
    await chooseSeveral(fakePlans({ ordered: ['Spinat', 'Porre'] }), 'Spinat', 'Grønkål')
    expect(panel()).toHaveTextContent('1 af de valgte er bestilt: spinat.')
    expect(panel()).not.toHaveTextContent('bliver stående')

    await pick('Slut')
    expect(panel()).toHaveTextContent('Bestillingerne bliver stående og skal stadig høstes.')
    await tap('Mængde')
    await pick(/^Kasse/)
    expect(panel()).toHaveTextContent('Bestillingerne ændres ikke')
  })

  it('are not mentioned when none of the chosen are', async () => {
    await chooseSeveral(fakePlans({ ordered: ['Porre'] }), 'Spinat')

    expect(panel()).not.toHaveTextContent('bestilt')
  })

  it('that cannot be read are said to be unknown, and the crops can still be saved', async () => {
    const api = fakePlans({ ordered: 'unavailable' })
    await chooseSeveral(api, 'Spinat')
    expect(panel()).toHaveTextContent('Det kan ikke ses, om de valgte afgrøder er bestilt.')

    await pick('Pause')
    await tap('Sæt 1 afgrøde på pause')
    expect(await screen.findByText('Spinat er sat på pause')).toBeInTheDocument()
  })
})

describe('when changing several crops fails (US-HL-04)', () => {
  it('without a connection nothing is changed, and everything is still chosen', async () => {
    const api = fakePlans({
      answer: () => ({ ok: false, reason: 'unavailable', removedCropIds: [] }),
    })
    await chooseSeveral(api, 'Spinat', 'Grønkål')
    await pick('Pause')
    await tap('Sæt 2 afgrøder på pause')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er ændret. Der er ingen forbindelse til serveren.',
    )
    expect(button('Sæt 2 afgrøder på pause')).toBeInTheDocument()
  })

  it('names a crop another gardener has removed, and the rest can be saved', async () => {
    let attempts = 0
    const api = fakePlans({
      answer: (plan) => {
        attempts += 1
        if (attempts === 1) {
          plan.items = plan.items.filter((item) => item.cropId !== 'Spinat')
          return { ok: false, reason: 'conflict', removedCropIds: ['Spinat'] }
        }
        return {
          ok: true,
          value: {
            changed: [{ id: 'Grønkål-item', cropId: 'Grønkål', status: 'PAUSE' }],
            notChangedCropIds: [],
          },
        }
      },
    })
    await chooseSeveral(api, 'Spinat', 'Grønkål')
    await pick('Pause')
    await tap('Sæt 2 afgrøder på pause')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er ændret. Spinat er fjernet fra høstlisten i mellemtiden. Den anden er stadig valgt.',
    )
    await waitFor(() =>
      expect(screen.queryByRole('checkbox', { name: 'Spinat' })).not.toBeInTheDocument(),
    )
    await tap('Sæt 1 afgrøde på pause')
    expect(await screen.findByText('Grønkål er sat på pause')).toBeInTheDocument()
  })

  it('a week that closed meanwhile says so and ends the mode', async () => {
    const api = fakePlans({
      answer: (plan) => {
        plan.closed = true
        return { ok: false, reason: 'conflict', removedCropIds: [] }
      },
    })
    await chooseSeveral(api, 'Spinat')
    await pick('Pause')
    await tap('Sæt 1 afgrøde på pause')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Ingen afgrøder er ændret. Ugen er afsluttet i mellemtiden.',
    )
    expect(window.scrollTo).toHaveBeenCalledWith(0, 0)
    expect(await screen.findByText(/Uge 50 er afsluttet og kan ikke ændres/)).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })
})

describe('going to another week with crops chosen (US-HL-04)', () => {
  it('asks first, and staying keeps what is chosen', async () => {
    await chooseSeveral(fakePlans(), 'Spinat', 'Grønkål')
    await tap('Vis uge 51')
    const dialog = screen.getByRole('alertdialog', { name: '2 valgte afgrøder er ikke ændret' })

    await userEvent.click(within(dialog).getByRole('button', { name: 'Bliv i uge 50' }))
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(box('Spinat')).toBeChecked()

    await tap('Vis uge 51')
    await tap('Gå til uge 51')
    expect(await screen.findByRole('region', { name: 'Afgrøder' })).toBeInTheDocument()
    expect(screen.queryByRole('checkbox')).not.toBeInTheDocument()
  })

  it('does not ask when nothing is chosen', async () => {
    await chooseSeveral(fakePlans())
    await tap('Vis uge 51')

    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    expect(await screen.findByRole('region', { name: 'Afgrøder' })).toBeInTheDocument()
  })

  it('does not ask while it is saving, and the answer leaves the other week alone', async () => {
    let answer: (result: ChangeItemsResult) => void = () => {}
    const api = fakePlans({ answer: () => new Promise((resolve) => (answer = resolve)) })
    await chooseSeveral(api, 'Spinat')
    await pick('Pause')
    await tap('Sæt 1 afgrøde på pause')
    await tap('Vis uge 51')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
    await screen.findByRole('region', { name: 'Afgrøder' })

    answer({
      ok: true,
      value: {
        changed: [{ id: 'Spinat-item', cropId: 'Spinat', status: 'PAUSE' }],
        notChangedCropIds: [],
      },
    })
    expect(await screen.findByText('Spinat er sat på pause')).toBeInTheDocument()
    expect(row('Spinat')).toHaveTextContent('I sæson')
  })
})

describe('changing several crops on a phone (US-HL-04)', () => {
  it('chooses in the list first, and sets the status in a view with a back button', async () => {
    onAPhone()
    const api = fakePlans()
    await chooseSeveral(api)
    expect(screen.queryByRole('region', { name: 'Ret valgte afgrøder' })).not.toBeInTheDocument()
    await tap('Ret afgrøder')
    expect(screen.getByText('Vælg mindst én afgrøde.')).toBeInTheDocument()

    await tap('Vælg alle i Kål')
    await tap('Ret 2 afgrøder')
    await pick('Slut')
    await tap('Tilbage til afgrøderne')
    await userEvent.click(box('Porre'))
    await tap('Ret 3 afgrøder')
    // The status is still chosen.
    await tap('Sæt 3 afgrøder til Slut')

    expect(await screen.findByText('3 afgrøder er sat til Slut')).toBeInTheDocument()
    expect(vi.mocked(api.changeItems).mock.calls[0]?.[2]).toEqual({ status: 'FINISHED' })
  })
})
