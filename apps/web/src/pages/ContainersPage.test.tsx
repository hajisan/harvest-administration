import { fireEvent, render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type {
  Container,
  ContainerInput,
  ContainersApi,
  ContainersResult,
} from '../containers/containersApi'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

const crate: Container = {
  id: '00000000-0000-0000-0000-00000000000c',
  name: 'Kasse',
  icon: 'CRATE',
  tareGrams: 1800,
}

function ok<T>(value: T): ContainersResult<T> {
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

function fakeContainersApi(
  existing: Container[] = [],
  overrides: Partial<ContainersApi> = {},
): ContainersApi {
  return {
    list: vi.fn(async () => ok(existing)),
    create: vi.fn(async (input: ContainerInput) =>
      ok<Container>({ id: crypto.randomUUID(), ...input }),
    ),
    change: vi.fn(async (id: string, input: ContainerInput) => ok<Container>({ id, ...input })),
    ...overrides,
  }
}

function renderContainers(api: ContainersApi) {
  render(
    <MemoryRouter initialEntries={['/admin/beholdere']}>
      <App authApi={fakeAuthApi()} containersApi={api} />
    </MemoryRouter>,
  )
}

async function fillContainer(name: string, tare: string, icon?: string) {
  fireEvent.click(await screen.findByRole('button', { name: 'Ny beholder' }))
  const form = screen.getByRole('form', { name: 'Ny beholder' })
  fireEvent.change(within(form).getByLabelText('Navn'), { target: { value: name } })
  fireEvent.change(within(form).getByLabelText('Tara (egenvægt)'), { target: { value: tare } })
  if (icon) fireEvent.click(within(form).getByRole('radio', { name: icon }))
  fireEvent.click(within(form).getByRole('button', { name: 'Gem beholder' }))
}

describe('containers (US-MD-03)', () => {
  it('AC1: an admin creates "Kasse" with 1,800 g and "Halv kasse" with 650 g', async () => {
    const api = fakeContainersApi()
    renderContainers(api)

    await fillContainer('Kasse', '1800', 'Kasse')
    await screen.findByRole('listitem', { name: 'Kasse' })
    await fillContainer('Halv kasse', '650', 'Lav kasse')

    const halfCrate = await screen.findByRole('listitem', { name: 'Halv kasse' })
    expect(within(halfCrate).getByText('Tara 650 g')).toBeInTheDocument()
    expect(
      within(screen.getByRole('listitem', { name: 'Kasse' })).getByText('Tara 1.800 g'),
    ).toBeInTheDocument()
    expect(api.create).toHaveBeenNthCalledWith(1, { name: 'Kasse', icon: 'CRATE', tareGrams: 1800 })
    expect(api.create).toHaveBeenNthCalledWith(2, {
      name: 'Halv kasse',
      icon: 'LOW_CRATE',
      tareGrams: 650,
    })
  })

  it.each(['0', '-650'])('AC2: a tare of %s g is rejected before saving', async (tare) => {
    const api = fakeContainersApi()
    renderContainers(api)

    await fillContainer('Kasse', tare, 'Kasse')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Taraen skal være et helt antal gram',
    )
    expect(api.create).not.toHaveBeenCalled()
  })

  it('AC2: a missing name is rejected before saving', async () => {
    const api = fakeContainersApi()
    renderContainers(api)

    await fillContainer('  ', '1800', 'Kasse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Skriv beholderens navn.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('AC2: a container rejected by the API shows why', async () => {
    renderContainers(
      fakeContainersApi([], {
        create: vi.fn(async () => ({ ok: false as const, reason: 'invalid' as const })),
      }),
    )

    await fillContainer('Kasse', '1800', 'Kasse')

    expect(await screen.findByRole('alert')).toHaveTextContent('Tjek felterne.')
  })

  it('AC3: shows a confirmation when the container is saved', async () => {
    renderContainers(fakeContainersApi())

    await fillContainer('Kasse', '1800', 'Kasse')

    expect(await screen.findByRole('status')).toHaveTextContent('Kasse er gemt')
  })

  it('AC3: Enter in the tare field saves the container', async () => {
    const user = userEvent.setup()
    const api = fakeContainersApi()
    renderContainers(api)

    await user.click(await screen.findByRole('button', { name: 'Ny beholder' }))
    const form = screen.getByRole('form', { name: 'Ny beholder' })
    await user.type(within(form).getByLabelText('Navn'), 'Spand')
    await user.click(within(form).getByRole('radio', { name: 'Spand' }))
    await user.type(within(form).getByLabelText('Tara (egenvægt)'), '400{Enter}')

    expect(await screen.findByRole('status')).toHaveTextContent('Spand er gemt')
    expect(api.create).toHaveBeenCalledWith({ name: 'Spand', icon: 'BUCKET', tareGrams: 400 })
  })

  it('AC5: the icon is chosen from the fixed set of five and shown with the container', async () => {
    renderContainers(fakeContainersApi([crate]))

    const card = await screen.findByRole('listitem', { name: 'Kasse' })
    expect(within(card).getByRole('img', { name: 'Kasse' })).toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Ny beholder' }))
    const form = screen.getByRole('form', { name: 'Ny beholder' })
    expect(
      within(form)
        .getAllByRole('radio')
        .map((radio) => radio.getAttribute('value')),
    ).toEqual(['CRATE', 'LOW_CRATE', 'BUCKET', 'TUB', 'BAG'])
  })

  it('AC2: a new container without an icon is rejected before saving', async () => {
    const api = fakeContainersApi()
    renderContainers(api)

    await fillContainer('Kasse', '1800')

    expect(await screen.findByRole('alert')).toHaveTextContent('Vælg et ikon.')
    expect(api.create).not.toHaveBeenCalled()
  })

  it("AC5: an admin changes a container's tare and icon", async () => {
    const api = fakeContainersApi([crate])
    renderContainers(api)

    const row = await screen.findByRole('listitem', { name: 'Kasse' })
    fireEvent.click(within(row).getByRole('button'))
    const form = screen.getByRole('form', { name: 'Ret Kasse' })
    fireEvent.change(within(form).getByLabelText('Tara (egenvægt)'), { target: { value: '1750' } })
    fireEvent.click(within(form).getByRole('radio', { name: 'Lav kasse' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Gem beholder' }))

    expect(await screen.findByRole('status')).toHaveTextContent('Kasse er gemt')
    expect(api.change).toHaveBeenCalledWith(crate.id, {
      name: 'Kasse',
      icon: 'LOW_CRATE',
      tareGrams: 1750,
    })
    const card = screen.getByRole('listitem', { name: 'Kasse' })
    expect(within(card).getByText('Tara 1.750 g')).toBeInTheDocument()
    expect(within(card).getByRole('img', { name: 'Lav kasse' })).toBeInTheDocument()
  })

  it('a name that already exists is rejected with a clear message', async () => {
    renderContainers(
      fakeContainersApi([crate], {
        create: vi.fn(async () => ({ ok: false as const, reason: 'name-taken' as const })),
      }),
    )

    await fillContainer('kasse', '1800', 'Kasse')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der findes allerede en beholder med det navn.',
    )
  })

  it('the tare field opens the numeric keyboard', async () => {
    renderContainers(fakeContainersApi())

    fireEvent.click(await screen.findByRole('button', { name: 'Ny beholder' }))

    expect(screen.getByLabelText('Tara (egenvægt)')).toHaveAttribute('inputmode', 'numeric')
  })

  it('the settings menu links users and containers', async () => {
    renderContainers(fakeContainersApi())

    const menu = await screen.findByRole('navigation', { name: 'Indstillinger' })
    expect(within(menu).getByRole('link', { name: 'Brugere' })).toHaveAttribute('href', '/admin')
    expect(within(menu).getByRole('link', { name: 'Beholdere' })).toHaveAttribute(
      'href',
      '/admin/beholdere',
    )
  })
})

describe('a container that counts as a fraction of another (US-BE-01 AC14)', () => {
  const halfCrate: Container = {
    id: '00000000-0000-0000-0000-00000000000d',
    name: 'Halv kasse',
    icon: 'LOW_CRATE',
    tareGrams: 650,
  }

  async function openHalfCrate() {
    const row = await screen.findByRole('listitem', { name: 'Halv kasse' })
    fireEvent.click(within(row).getByRole('button'))
    return screen.getByRole('form', { name: 'Ret Halv kasse' })
  }

  it('an admin sets that "Halv kasse" counts as ½ "Kasse"', async () => {
    const api = fakeContainersApi([crate, halfCrate])
    renderContainers(api)

    const form = await openHalfCrate()
    await userEvent.selectOptions(within(form).getByLabelText('Tæller som (valgfri)'), crate.id)
    fireEvent.click(within(form).getByRole('button', { name: '½' }))
    fireEvent.click(within(form).getByRole('button', { name: 'Gem beholder' }))

    await vi.waitFor(() =>
      expect(api.change).toHaveBeenCalledWith(halfCrate.id, {
        name: 'Halv kasse',
        icon: 'LOW_CRATE',
        tareGrams: 650,
        countsAs: { containerId: crate.id, numerator: 1, denominator: 2 },
      }),
    )
    expect(
      await screen.findByText('Tara 650 g, tæller som ½ kasse', { exact: false }),
    ).toBeInTheDocument()
  })

  it('asks for the fraction when only the container is chosen', async () => {
    const api = fakeContainersApi([crate, halfCrate])
    renderContainers(api)

    const form = await openHalfCrate()
    await userEvent.selectOptions(within(form).getByLabelText('Tæller som (valgfri)'), crate.id)
    fireEvent.click(within(form).getByRole('button', { name: 'Gem beholder' }))

    expect(await within(form).findByText('Vælg, hvor meget den tæller som.')).toBeInTheDocument()
    expect(api.change).not.toHaveBeenCalled()

    fireEvent.click(within(form).getByRole('button', { name: '½' }))
    expect(within(form).queryByText('Vælg, hvor meget den tæller som.')).not.toBeInTheDocument()
  })

  it('choosing no other container removes the fraction', async () => {
    const counting = {
      ...halfCrate,
      countsAs: { containerId: crate.id, numerator: 1, denominator: 2 },
    }
    const api = fakeContainersApi([crate, counting])
    renderContainers(api)

    const form = await openHalfCrate()
    expect(within(form).getByRole('button', { name: '½' })).toHaveAttribute('aria-pressed', 'true')
    await userEvent.selectOptions(within(form).getByLabelText('Tæller som (valgfri)'), '')
    expect(within(form).queryByRole('button', { name: '½' })).not.toBeInTheDocument()
    fireEvent.click(within(form).getByRole('button', { name: 'Gem beholder' }))

    await vi.waitFor(() =>
      expect(api.change).toHaveBeenCalledWith(halfCrate.id, {
        name: 'Halv kasse',
        icon: 'LOW_CRATE',
        tareGrams: 650,
        countsAs: undefined,
      }),
    )
  })

  it('keeps it to one level: a container that others count as cannot count as another', async () => {
    const counting = {
      ...halfCrate,
      countsAs: { containerId: crate.id, numerator: 1, denominator: 2 },
    }
    renderContainers(fakeContainersApi([crate, counting]))

    const row = await screen.findByRole('listitem', { name: 'Kasse' })
    fireEvent.click(within(row).getByRole('button'))
    const form = screen.getByRole('form', { name: 'Ret Kasse' })

    expect(within(form).queryByLabelText('Tæller som (valgfri)')).not.toBeInTheDocument()
    expect(within(form).getByText(/Andre beholdere tæller som en del af kasse/)).toBeInTheDocument()
  })

  it('offers only containers that count as no other container', async () => {
    const quarter: Container = {
      id: '00000000-0000-0000-0000-00000000000e',
      name: 'Kvart kasse',
      icon: 'LOW_CRATE',
      tareGrams: 400,
      countsAs: { containerId: crate.id, numerator: 1, denominator: 4 },
    }
    renderContainers(fakeContainersApi([crate, halfCrate, quarter]))

    const form = await openHalfCrate()
    const options = within(within(form).getByLabelText('Tæller som (valgfri)')).getAllByRole(
      'option',
    )

    expect(options.map((option) => option.textContent)).toEqual(['Ingen anden beholder', 'Kasse'])
  })
})
