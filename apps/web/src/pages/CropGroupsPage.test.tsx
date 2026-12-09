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
    listCrops: vi.fn(),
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

describe('categories and plant families (US-MD-01)', () => {
  it('AC4: an admin creates a category', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await screen.findByRole('form', { name: 'Ny kategori' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Rodfrugter' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Tilføj' }))

    const section = screen.getByRole('region', { name: 'Kategorier' })
    expect(await within(section).findByRole('status')).toHaveTextContent('Rodfrugter er gemt.')
    expect(api.createCategory).toHaveBeenCalledWith('Rodfrugter')
    expect(
      within(section)
        .getAllByRole('listitem')
        .map((item) => item.getAttribute('aria-label')),
    ).toEqual(['Kål', 'Rodfrugter'])
    expect(within(form).getByLabelText('Navn')).toHaveValue('')
  })

  it('AC4: an admin renames a category', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    fireEvent.click(await screen.findByRole('button', { name: 'Omdøb Kål' }))
    const form = screen.getByRole('form', { name: 'Omdøb Kål' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Kålafgrøder' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Kålafgrøder er gemt.')
    expect(api.renameCategory).toHaveBeenCalledWith(cabbages.id, 'Kålafgrøder')
    expect(screen.getByRole('listitem', { name: 'Kålafgrøder' })).toBeInTheDocument()
  })

  it('AC4: an admin creates and renames a plant family', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await screen.findByRole('form', { name: 'Ny plantefamilie' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'Korsblomst' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Tilføj' }))
    fireEvent.click(await screen.findByRole('button', { name: 'Omdøb Korsblomst' }))
    const rename = screen.getByRole('form', { name: 'Omdøb Korsblomst' })
    fireEvent.change(within(rename).getByLabelText('Navn'), {
      target: { value: 'Korsblomstfamilien' },
    })
    fireEvent.click(within(rename).getByRole('button', { name: 'Gem' }))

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

    const form = await screen.findByRole('form', { name: 'Ny kategori' })
    fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: 'kål' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Tilføj' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent(
      'Der findes allerede en kategori med det navn.',
    )
  })

  it('a missing name is rejected before saving', async () => {
    const api = fakeCropsApi()
    renderGroups(api)

    const form = await screen.findByRole('form', { name: 'Ny plantefamilie' })
    fireEvent.click(within(form).getByRole('button', { name: 'Tilføj' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('Skriv plantefamiliens navn.')
    expect(api.createPlantFamily).not.toHaveBeenCalled()
  })
})
