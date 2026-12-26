import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { Container, ContainersApi } from '../containers/containersApi'
import type { Crop, CropInput, CropsApi, CropsResult } from '../crops/cropsApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

const cabbages = { id: '00000000-0000-0000-0000-0000000000c1', name: 'Kål' }
const roots = { id: '00000000-0000-0000-0000-0000000000c2', name: 'Rodfrugter' }
const brassicaceae = { id: '00000000-0000-0000-0000-0000000000f1', name: 'Korsblomstfamilien' }
const crate: Container = {
  id: '00000000-0000-0000-0000-00000000000a',
  name: 'Kasse',
  icon: 'CRATE',
  tareGrams: 1800,
}
const halfCrate: Container = {
  id: '00000000-0000-0000-0000-00000000000b',
  name: 'Halv kasse',
  icon: 'LOW_CRATE',
  tareGrams: 650,
}
const bucket: Container = {
  id: '00000000-0000-0000-0000-00000000000c',
  name: 'Spand',
  icon: 'BUCKET',
  tareGrams: 400,
}
const kale: Crop = {
  id: '00000000-0000-0000-0000-0000000000a1',
  name: 'Grønkål',
  variety: 'Red Russian',
  categoryId: cabbages.id,
  plantFamilyId: brassicaceae.id,
  expectedFromWeek: 30,
  expectedToWeek: 48,
  containerIds: [crate.id],
  archived: false,
}

function ok<T>(value: T): CropsResult<T> {
  return { ok: true, value }
}

function fakeAuthApi(): AuthApi {
  return {
    currentUser: vi.fn(async () => me),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

function stored(id: string, input: CropInput, archived = false): Crop {
  return { id, ...input, containerIds: input.containerIds ?? [], archived }
}

function fakeCropsApi(crops: Crop[] = [], overrides: Partial<CropsApi> = {}): CropsApi {
  return {
    listCrops: vi.fn(async () => ok(crops)),
    createCrop: vi.fn(async (input: CropInput) => ok(stored(crypto.randomUUID(), input))),
    changeCrop: vi.fn(async (id: string, input: CropInput) => ok(stored(id, input))),
    archiveCrop: vi.fn(async (id: string) =>
      ok({ ...crops.find((c) => c.id === id)!, archived: true }),
    ),
    restoreCrop: vi.fn(async (id: string) =>
      ok({ ...crops.find((c) => c.id === id)!, archived: false }),
    ),
    listCategories: vi.fn(async () => ok([cabbages, roots])),
    createCategory: vi.fn(),
    renameCategory: vi.fn(),
    listPlantFamilies: vi.fn(async () => ok([brassicaceae])),
    createPlantFamily: vi.fn(),
    renamePlantFamily: vi.fn(),
    ...overrides,
  }
}

const containersApi: ContainersApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [crate, halfCrate, bucket] })),
  create: vi.fn(),
  change: vi.fn(),
}

function renderCrops(api: CropsApi) {
  render(
    <MemoryRouter initialEntries={['/admin/afgroeder']}>
      <App authApi={fakeAuthApi()} cropsApi={api} containersApi={containersApi} />
    </MemoryRouter>,
  )
}

async function openNewCrop() {
  fireEvent.click(await screen.findByRole('button', { name: 'Ny afgrøde' }))
  return screen.getByRole('form', { name: 'Ny afgrøde' })
}

function fill(form: HTMLElement, label: string, value: string) {
  fireEvent.change(within(form).getByLabelText(label), { target: { value } })
}

/** Opens the crop in the detail panel by tapping its row. */
async function chooseCrop(name: string) {
  const row = await screen.findByRole('listitem', { name })
  fireEvent.click(within(row).getByRole('button'))
}

/** The category heading a row stands under in the list. */
function groupOf(row: HTMLElement): string | null {
  let item = row.previousElementSibling
  while (item && !item.classList.contains('hv-list-group')) item = item.previousElementSibling
  return item?.firstChild?.textContent?.trim() ?? null
}

describe('crops (US-MD-01)', () => {
  it('AC1: an admin creates "Grønkål, Red Russian" in Kål and Korsblomstfamilien, weeks 30–48', async () => {
    const api = fakeCropsApi()
    renderCrops(api)

    const form = await openNewCrop()
    fill(form, 'Navn', 'Grønkål')
    fill(form, 'Sort (valgfri)', 'Red Russian')
    fill(form, 'Kategori', cabbages.id)
    fill(form, 'Plantefamilie (valgfri)', brassicaceae.id)
    fill(form, 'Fra uge', '30')
    fill(form, 'Til uge', '48')
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Grønkål, Red Russian er gemt')
    expect(api.createCrop).toHaveBeenCalledWith({
      name: 'Grønkål',
      variety: 'Red Russian',
      categoryId: cabbages.id,
      plantFamilyId: brassicaceae.id,
      expectedFromWeek: 30,
      expectedToWeek: 48,
      containerIds: [],
    })
    const card = screen.getByRole('listitem', { name: 'Grønkål, Red Russian' })
    expect(groupOf(card)).toBe('Kål')
    expect(within(card).getByText('Korsblomstfamilien, uge 30–48')).toBeInTheDocument()
  })

  it('AC1: the week fields open the numeric keyboard', async () => {
    renderCrops(fakeCropsApi())

    const form = await openNewCrop()
    expect(within(form).getByLabelText('Fra uge')).toHaveAttribute('inputmode', 'numeric')
    expect(within(form).getByLabelText('Til uge')).toHaveAttribute('inputmode', 'numeric')
  })

  it('AC1: Enter in a week field saves the crop', async () => {
    const user = userEvent.setup()
    const api = fakeCropsApi()
    renderCrops(api)

    await user.click(await screen.findByRole('button', { name: 'Ny afgrøde' }))
    const form = screen.getByRole('form', { name: 'Ny afgrøde' })
    await user.type(within(form).getByLabelText('Navn'), 'Rabarber')
    await user.selectOptions(within(form).getByLabelText('Kategori'), roots.id)
    await user.type(within(form).getByLabelText('Fra uge'), '16')
    await user.type(within(form).getByLabelText('Til uge'), '26{Enter}')

    expect(await screen.findByRole('status')).toHaveTextContent('Rabarber er gemt')
  })

  it('AC1: plant family, variety and weeks are optional', async () => {
    const api = fakeCropsApi()
    renderCrops(api)

    const form = await openNewCrop()
    fill(form, 'Navn', 'Rabarber')
    fill(form, 'Kategori', roots.id)
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Rabarber er gemt')
    expect(api.createCrop).toHaveBeenCalledWith({
      name: 'Rabarber',
      categoryId: roots.id,
      containerIds: [],
    })
  })

  it('AC2: a crop that already exists is rejected with a clear message', async () => {
    renderCrops(
      fakeCropsApi([kale], {
        createCrop: vi.fn(async () => ({ ok: false as const, reason: 'name-taken' as const })),
      }),
    )

    const form = await openNewCrop()
    fill(form, 'Navn', 'grønkål')
    fill(form, 'Sort (valgfri)', 'Red Russian')
    fill(form, 'Kategori', cabbages.id)
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Der findes allerede en afgrøde med det navn og den sort.',
    )
    expect(within(form).getByLabelText('Navn')).toHaveAttribute('aria-invalid', 'true')
  })

  it('a crop without a name or category is rejected before saving', async () => {
    const api = fakeCropsApi()
    renderCrops(api)

    const form = await openNewCrop()
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Skriv afgrødens navn.')

    fill(form, 'Navn', 'Grønkål')
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))
    expect(await within(form).findByRole('alert')).toHaveTextContent('Vælg en kategori.')
    expect(api.createCrop).not.toHaveBeenCalled()
  })

  it('only one expected week is rejected before saving', async () => {
    const api = fakeCropsApi()
    renderCrops(api)

    const form = await openNewCrop()
    fill(form, 'Navn', 'Grønkål')
    fill(form, 'Kategori', cabbages.id)
    fill(form, 'Fra uge', '30')
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Udfyld både fra uge og til uge',
    )
    expect(api.createCrop).not.toHaveBeenCalled()
  })

  it('AC3: archiving a crop hides it, and it can be shown and restored', async () => {
    const api = fakeCropsApi([kale])
    renderCrops(api)

    await chooseCrop('Grønkål, Red Russian')
    fireEvent.click(screen.getByRole('button', { name: 'Arkivér Grønkål, Red Russian' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Grønkål, Red Russian er arkiveret')
    expect(api.archiveCrop).toHaveBeenCalledWith(kale.id)
    expect(screen.queryByRole('listitem', { name: 'Grønkål, Red Russian' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('switch', { name: 'Vis arkiverede (1)' }))
    const card = screen.getByRole('listitem', { name: 'Grønkål, Red Russian' })
    expect(within(card).getByText(/^Arkiveret, /)).toBeInTheDocument()

    await chooseCrop('Grønkål, Red Russian')
    fireEvent.click(screen.getByRole('button', { name: 'Genskab Grønkål, Red Russian' }))
    expect(await screen.findByText('Grønkål, Red Russian er genskabt')).toBeInTheDocument()
    expect(api.restoreCrop).toHaveBeenCalledWith(kale.id)
  })

  it('AC3: archived crops are hidden until asked for', async () => {
    renderCrops(fakeCropsApi([{ ...kale, archived: true }]))

    expect(await screen.findByRole('switch', { name: 'Vis arkiverede (1)' })).not.toBeChecked()
    expect(screen.queryByRole('listitem', { name: 'Grønkål, Red Russian' })).not.toBeInTheDocument()
  })

  it('AC5: an admin links a crop to "Kasse" and "Halv kasse" only', async () => {
    const api = fakeCropsApi([kale])
    renderCrops(api)

    await chooseCrop('Grønkål, Red Russian')
    const form = screen.getByRole('form', { name: 'Ret Grønkål, Red Russian' })
    expect(within(form).getByRole('checkbox', { name: 'Kasse' })).toBeChecked()
    fireEvent.click(within(form).getByRole('checkbox', { name: 'Halv kasse' }))
    expect(within(form).getByRole('checkbox', { name: 'Spand' })).not.toBeChecked()
    fireEvent.click(within(form).getByRole('button', { name: 'Gem afgrøde' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Grønkål, Red Russian er gemt')
    expect(api.changeCrop).toHaveBeenCalledWith(
      kale.id,
      expect.objectContaining({ containerIds: [crate.id, halfCrate.id] }),
    )
    const saved = screen.getByRole('form', { name: 'Ret Grønkål, Red Russian' })
    expect(within(saved).getByRole('checkbox', { name: 'Halv kasse' })).toBeChecked()
  })

  it('AC5: a crop without containers has none ticked', async () => {
    renderCrops(fakeCropsApi([{ ...kale, containerIds: [] }]))

    await chooseCrop('Grønkål, Red Russian')
    const form = screen.getByRole('form', { name: 'Ret Grønkål, Red Russian' })
    for (const box of within(form).getAllByRole('checkbox')) expect(box).not.toBeChecked()
  })

  it('crops are grouped by category', async () => {
    const beetroot: Crop = {
      id: '00000000-0000-0000-0000-0000000000a2',
      name: 'Rødbede',
      categoryId: roots.id,
      containerIds: [],
      archived: false,
    }
    renderCrops(fakeCropsApi([kale, beetroot]))

    expect(groupOf(await screen.findByRole('listitem', { name: 'Rødbede' }))).toBe('Rodfrugter')
    expect(groupOf(screen.getByRole('listitem', { name: 'Grønkål, Red Russian' }))).toBe('Kål')
  })

  it('points to categories first when there are none', async () => {
    renderCrops(fakeCropsApi([], { listCategories: vi.fn(async () => ok([])) }))

    expect(
      await screen.findByRole('link', { name: 'Gå til Kategorier og plantefamilier' }),
    ).toHaveAttribute('href', '/admin/kategorier')
    expect(screen.queryByRole('button', { name: 'Ny afgrøde' })).not.toBeInTheDocument()
  })

  it('AC6: a refusal from the API is shown', async () => {
    renderCrops(
      fakeCropsApi([kale], {
        archiveCrop: vi.fn(async () => ({ ok: false as const, reason: 'forbidden' as const })),
      }),
    )

    await chooseCrop('Grønkål, Red Russian')
    fireEvent.click(screen.getByRole('button', { name: 'Arkivér Grønkål, Red Russian' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Kun administratorer kan oprette og rette afgrøder.',
    )
  })
})
