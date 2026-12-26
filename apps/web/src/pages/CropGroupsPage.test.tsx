import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { CropsApi, CropsResult } from '../crops/cropsApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

const cabbages = { id: '00000000-0000-0000-0000-0000000000c1', name: 'Kål' }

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

function fakeCropsApi(overrides: Partial<CropsApi> = {}): CropsApi {
  return {
    listCrops: vi.fn(async () => ok([])),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ok([cabbages])),
    createCategory: vi.fn(async (name: string) => ok({ id: crypto.randomUUID(), name })),
    renameCategory: vi.fn(async (id: string, name: string) => ok({ id, name })),
    listPlantFamilies: vi.fn(async () => ok([])),
    createPlantFamily: vi.fn(async (name: string) => ok({ id: crypto.randomUUID(), name })),
    renamePlantFamily: vi.fn(async (id: string, name: string) => ok({ id, name })),
    ...overrides,
  }
}

function renderGroups(api: CropsApi) {
  render(
    <MemoryRouter initialEntries={['/admin/kategorier']}>
      <App authApi={fakeAuthApi()} cropsApi={api} />
    </MemoryRouter>,
  )
}

/** Opens a category or plant family in the detail panel by tapping its row. */
async function choose(name: string) {
  const row = await screen.findByRole('listitem', { name })
  fireEvent.click(within(row).getByRole('button'))
}

/** Both are in the header's "+ Ny" menu. */
async function openNew(item: 'Ny kategori' | 'Ny plantefamilie') {
  fireEvent.click(await screen.findByRole('button', { name: 'Ny' }))
  fireEvent.click(screen.getByRole('menuitem', { name: item }))
  return screen.getByRole('form', { name: item })
}

describe('categories and plant families (US-MD-01)', () => {
  it('AC4: an admin creates a category', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await openNew('Ny kategori')
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Rodfrugter' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Opret kategori' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Rodfrugter er gemt')
    expect(api.createCategory).toHaveBeenCalledWith('Rodfrugter')
    const list = screen.getByRole('list')
    expect(
      within(list)
        .getAllByRole('listitem')
        .map((item) => item.textContent),
    ).toEqual(['KålIngen afgrøder', 'RodfrugterIngen afgrøder', 'Ingen plantefamilier endnu'])
  })

  it('AC4: an admin renames a category, and the list says how many crops use it', async () => {
    const api = fakeCropsApi({
      listCrops: vi.fn(async () =>
        ok([
          {
            id: 'kale',
            name: 'Grønkål',
            categoryId: cabbages.id,
            containerIds: [],
            archived: false,
          },
        ]),
      ),
    })
    renderGroups(api)

    const row = await screen.findByRole('listitem', { name: 'Kål' })
    expect(within(row).getByText('1 afgrøde')).toBeInTheDocument()
    await choose('Kål')
    const form = screen.getByRole('form', { name: 'Omdøb Kål' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Kålafgrøder' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem navn' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Kålafgrøder er gemt')
    expect(api.renameCategory).toHaveBeenCalledWith(cabbages.id, 'Kålafgrøder')
    expect(screen.getByRole('listitem', { name: 'Kålafgrøder' })).toBeInTheDocument()
  })

  it('AC4: an admin creates and renames a plant family', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await openNew('Ny plantefamilie')
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Korsblomst' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Opret plantefamilie' }))
    const rename = await screen.findByRole('form', { name: 'Omdøb Korsblomst' })
    fireEvent.change(within(rename).getByLabelText('Navn'), {
      target: { value: 'Korsblomstfamilien' },
    })
    fireEvent.click(within(rename).getByRole('button', { name: 'Gem navn' }))

    expect(await screen.findByRole('listitem', { name: 'Korsblomstfamilien' })).toBeInTheDocument()
    expect(api.createPlantFamily).toHaveBeenCalledWith('Korsblomst')
    expect(api.renamePlantFamily).toHaveBeenCalledWith(expect.any(String), 'Korsblomstfamilien')
  })

  it('a name that already exists is rejected with a clear message', async () => {
    renderGroups(
      fakeCropsApi({
        createCategory: vi.fn(async () => ({ ok: false as const, reason: 'name-taken' as const })),
      }),
    )

    const form = await openNew('Ny kategori')
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'kål' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Opret kategori' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Der findes allerede en kategori med det navn.',
    )
  })

  it('a missing name is rejected before saving', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await openNew('Ny plantefamilie')
    fireEvent.click(within(form).getByRole('button', { name: 'Opret plantefamilie' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('Skriv plantefamiliens navn.')
    expect(api.createPlantFamily).not.toHaveBeenCalled()
  })
})
