import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { Season, SeasonInput, SeasonsApi, SeasonsResult } from '../seasons/seasonsApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

const winter2026: Season = {
  id: 'id-Winter',
  name: 'Winter',
  fromWeek: 49,
  toWeek: 12,
  spansNewYear: true,
  year: 2026,
  startsOn: '2026-11-30',
  endsOn: '2027-03-28',
}

const winter2027: Season = {
  ...winter2026,
  year: 2027,
  startsOn: '2027-12-06',
  endsOn: '2028-03-26',
}

const summer2026: Season = {
  id: 'id-Summer',
  name: 'Summer',
  fromWeek: 23,
  toWeek: 48,
  spansNewYear: false,
  year: 2026,
  startsOn: '2026-06-01',
  endsOn: '2026-11-29',
}

function ok<T>(value: T): SeasonsResult<T> {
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

/** Answers like the API: the dates only depend on the weeks and the year asked for. */
function fakeSeasonsApi(existing: Season[] = [], overrides: Partial<SeasonsApi> = {}): SeasonsApi {
  return {
    list: vi.fn(async (year: number) =>
      ok(year === 2027 ? existing.map((s) => (s.id === winter2026.id ? winter2027 : s)) : existing),
    ),
    create: vi.fn(async (year: number, input: SeasonInput) =>
      ok<Season>({ ...winter2026, id: crypto.randomUUID(), year, ...input }),
    ),
    change: vi.fn(async (year: number, id: string, input: SeasonInput) =>
      ok<Season>({ ...(existing.find((s) => s.id === id) ?? winter2026), year, ...input }),
    ),
    remove: vi.fn(async () => ok(null)),
    ...overrides,
  }
}

function renderSeasons(api: SeasonsApi) {
  render(
    <MemoryRouter initialEntries={['/admin/saesoner']}>
      <App authApi={fakeAuthApi()} seasonsApi={api} seasonsYear={2026} />
    </MemoryRouter>,
  )
}

async function fillIn(form: HTMLElement, name: string, from: string, to: string) {
  fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: name } })
  fireEvent.change(within(form).getByLabelText('Fra uge'), { target: { value: from } })
  fireEvent.change(within(form).getByLabelText('Til uge'), { target: { value: to } })
  await userEvent.click(within(form).getByRole('button', { name: 'Gem sæson' }))
}

/** Opens the season in the detail panel by tapping its row. */
async function chooseSeason(name: string) {
  const row = await screen.findByRole('listitem', { name })
  await userEvent.click(within(row).getByRole('button'))
}

describe('seasons (US-MD-04)', () => {
  it('AC1: an admin defines winter as week 49 to week 12 across the new year', async () => {
    const api = fakeSeasonsApi()
    renderSeasons(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny sæson' }))
    await fillIn(screen.getByRole('form', { name: 'Ny sæson' }), ' Winter ', '49', '12')

    expect(api.create).toHaveBeenCalledWith(2026, { name: 'Winter', fromWeek: 49, toWeek: 12 })
    expect(await screen.findByRole('status')).toHaveTextContent('Winter er gemt')
    const card = screen.getByRole('listitem', { name: 'Winter 2026/27' })
    expect(within(card).getByText('Uge 49–12, 30. nov. – 28. mar. 2027')).toBeInTheDocument()
  })

  it('AC2: winter belongs to the year it starts in and moves with the shown year', async () => {
    const api = fakeSeasonsApi([summer2026, winter2026])
    renderSeasons(api)

    const winter = await screen.findByRole('listitem', { name: 'Winter 2026/27' })
    expect(within(winter).getByText('Uge 49–12, 30. nov. – 28. mar. 2027')).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: 'Summer' })).getByText(
        'Uge 23–48, 1. jun. – 29. nov.',
      ),
    ).toBeInTheDocument()

    await userEvent.click(screen.getByRole('button', { name: 'Vis 2027' }))

    expect(api.list).toHaveBeenLastCalledWith(2027)
    const nextWinter = await screen.findByRole('listitem', { name: 'Winter 2027/28' })
    expect(within(nextWinter).getByText('Uge 49–12, 6. dec. – 26. mar. 2028')).toBeInTheDocument()
  })

  it('AC4: weeks outside 1–53 are rejected before the request', async () => {
    const api = fakeSeasonsApi()
    renderSeasons(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny sæson' }))
    await fillIn(screen.getByRole('form', { name: 'Ny sæson' }), 'Winter', '49', '54')

    expect(screen.getByRole('alert')).toHaveTextContent('Ugerne skal være hele tal fra 1 til 53.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('a season needs a name and both weeks', async () => {
    const api = fakeSeasonsApi()
    renderSeasons(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny sæson' }))
    const form = screen.getByRole('form', { name: 'Ny sæson' })
    await fillIn(form, '', '49', '12')
    expect(screen.getByRole('alert')).toHaveTextContent('Skriv sæsonens navn.')

    await fillIn(form, 'Winter', '', '')
    expect(screen.getByRole('alert')).toHaveTextContent('Udfyld både fra uge og til uge.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('the week fields open the numeric keyboard', async () => {
    renderSeasons(fakeSeasonsApi())

    await userEvent.click(await screen.findByRole('button', { name: 'Ny sæson' }))

    expect(screen.getByLabelText('Fra uge')).toHaveAttribute('inputmode', 'numeric')
    expect(screen.getByLabelText('Til uge')).toHaveAttribute('inputmode', 'numeric')
  })

  it('an admin changes the weeks of a season', async () => {
    const api = fakeSeasonsApi([winter2026])
    renderSeasons(api)

    await chooseSeason('Winter 2026/27')
    await fillIn(screen.getByRole('form', { name: 'Ret Winter' }), 'Winter', '50', '10')

    expect(api.change).toHaveBeenCalledWith(2026, winter2026.id, {
      name: 'Winter',
      fromWeek: 50,
      toWeek: 10,
    })
    expect(await screen.findByText(/^Uge 50–10, /)).toBeInTheDocument()
  })

  it('a name that is taken is explained', async () => {
    const api = fakeSeasonsApi([], {
      create: vi.fn(async () => ({ ok: false as const, reason: 'name-taken' as const })),
    })
    renderSeasons(api)

    await userEvent.click(await screen.findByRole('button', { name: 'Ny sæson' }))
    await fillIn(screen.getByRole('form', { name: 'Ny sæson' }), 'Winter', '49', '12')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der findes allerede en sæson med det navn.',
    )
  })

  it('a season is deleted only after confirming', async () => {
    const api = fakeSeasonsApi([summer2026, winter2026])
    renderSeasons(api)

    await chooseSeason('Winter 2026/27')
    await userEvent.click(screen.getByRole('button', { name: 'Slet Winter' }))
    expect(api.remove).not.toHaveBeenCalled()
    await userEvent.click(screen.getByRole('button', { name: 'Slet sæsonen' }))

    expect(api.remove).toHaveBeenCalledWith(winter2026.id)
    expect(await screen.findByRole('status')).toHaveTextContent('Winter er slettet')
    expect(screen.queryByRole('listitem', { name: 'Winter 2026/27' })).not.toBeInTheDocument()
    expect(screen.getByRole('listitem', { name: 'Summer' })).toBeInTheDocument()
  })

  it('cancelling a delete keeps the season', async () => {
    const api = fakeSeasonsApi([winter2026])
    renderSeasons(api)

    await chooseSeason('Winter 2026/27')
    await userEvent.click(screen.getByRole('button', { name: 'Slet Winter' }))
    await userEvent.click(screen.getByRole('button', { name: 'Behold sæsonen' }))

    expect(api.remove).not.toHaveBeenCalled()
    expect(screen.getByRole('button', { name: 'Slet Winter' })).toBeInTheDocument()
  })

  it('the menu leads to the seasons', async () => {
    renderSeasons(fakeSeasonsApi())

    expect(await screen.findByRole('link', { name: 'Sæsoner' })).toHaveAttribute(
      'href',
      '/admin/saesoner',
    )
    expect(screen.getByRole('heading', { name: 'Sæsoner' })).toBeInTheDocument()
  })
})
