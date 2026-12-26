import { cleanup, fireEvent, render, screen, within } from '@testing-library/react'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import { initials } from './initials'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function authApiFor(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(),
    changePassword: vi.fn(),
    logOut: vi.fn(async () => undefined),
  }
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

function renderAt(path: string, user: CurrentUser) {
  const element = <App authApi={authApiFor(user)} organisationApi={organisationApi} />
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

/** Makes the shell believe it runs on a phone (below 900px). */
function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('top bar', () => {
  it('shows the farm’s name from the organisation', async () => {
    renderAt('/gartner', userWith('GARDENER'))

    const header = await screen.findByRole('banner')
    expect(await within(header).findByText('Example Farm')).toBeInTheDocument()
  })

  it('marks the open tab as the current page', async () => {
    renderAt('/priser', userWith('GARDENER'))

    const tabs = await screen.findByRole('navigation', { name: 'Skærme' })
    expect(within(tabs).getByRole('link', { name: 'Priser' })).toHaveAttribute(
      'aria-current',
      'page',
    )
    expect(within(tabs).getByRole('link', { name: 'Dagens høst' })).not.toHaveAttribute(
      'aria-current',
    )
  })

  it('marks the gear while a settings page is open', async () => {
    renderAt('/admin/kunder', userWith('ADMIN'))

    expect(await screen.findByRole('link', { name: 'Indstillinger' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})

describe('profile menu', () => {
  it('shows the user’s initials and opens with name and roles', async () => {
    renderAt('/gartner', userWith('ADMIN', 'GARDENER'))

    const button = await screen.findByRole('button', { name: 'Profil: Test User' })
    expect(button).toHaveTextContent('TU')
    expect(button).toHaveAttribute('aria-expanded', 'false')
    fireEvent.click(button)

    const menu = screen.getByRole('menu', { name: 'Profil' })
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(within(menu).getByText('Gartner, Administrator')).toBeInTheDocument()
    expect(within(menu).getByRole('menuitem', { name: 'Skift adgangskode' })).toHaveFocus()
    expect(within(menu).getByRole('menuitem', { name: 'Log ud' })).toBeInTheDocument()
  })

  it.each<[string, string, Role[]]>([
    ['a gardener on Vejning', '/vejning', ['GARDENER']],
    ['a kitchen on Bestilling', '/koekken', ['KITCHEN']],
    ['an administrator on a settings page', '/admin/kunder', ['ADMIN']],
    ['a user without a role', '/ingen-adgang', []],
  ])('US-AU-05 AC4: %s reaches «Skift adgangskode» in two taps', async (_, path, roles) => {
    for (const phone of [false, true]) {
      if (phone) onPhone()
      renderAt(path, userWith(...roles))

      fireEvent.click(await screen.findByRole('button', { name: 'Profil: Test User' }))
      fireEvent.click(screen.getByRole('menuitem', { name: 'Skift adgangskode' }))

      expect(await screen.findByRole('heading', { name: 'Skift adgangskode' })).toBeInTheDocument()
      expect(screen.queryByRole('menu')).not.toBeInTheDocument()
      cleanup()
    }
  })

  it('closes with Esc and gives focus back to the initials', async () => {
    renderAt('/gartner', userWith('GARDENER'))

    const button = await screen.findByRole('button', { name: 'Profil: Test User' })
    fireEvent.click(button)
    fireEvent.keyDown(screen.getByRole('menu'), { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(button).toHaveFocus()
  })

  it('closes when the user presses outside it', async () => {
    renderAt('/gartner', userWith('GARDENER'))

    fireEvent.click(await screen.findByRole('button', { name: 'Profil: Test User' }))
    fireEvent.pointerDown(document.body)

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it.each([
    ['Jonas Berg', 'JB'],
    ['Anne Marie Holm', 'AH'],
    ['Cher', 'C'],
    ['  øjvind  ågård ', 'ØÅ'],
  ])('writes the initials of %s as %s', (name, expected) => {
    expect(initials(name)).toBe(expected)
  })
})

describe('bottom navigation on a phone', () => {
  it('shows the tabs at the bottom instead of in the top bar', async () => {
    onPhone()
    renderAt('/gartner', userWith('GARDENER', 'ADMIN'))

    const tabs = await screen.findByRole('navigation', { name: 'Skærme' })
    expect(within(screen.getByRole('banner')).queryByRole('navigation')).not.toBeInTheDocument()
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Høstliste', 'Dagens høst', 'Vejning', 'Priser'])
  })

  it('keeps the gear in the top bar for an administrator until US-AU-07', async () => {
    onPhone()
    renderAt('/priser', userWith('ADMIN'))

    const header = await screen.findByRole('banner')
    expect(within(header).getByRole('link', { name: 'Indstillinger' })).toBeInTheDocument()
  })
})

describe('what a kitchen sees (US-AU-04)', () => {
  it.each([
    ['an iPad', false],
    ['a phone', true],
  ])('AC3: only Bestilling and the profile menu on %s', async (_, phone) => {
    if (phone) onPhone()
    renderAt('/koekken', userWith('KITCHEN'))

    const tabs = await screen.findByRole('navigation', { name: 'Skærme' })
    expect(
      within(tabs)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual(['Bestilling'])
    expect(screen.queryByRole('link', { name: 'Indstillinger' })).not.toBeInTheDocument()

    fireEvent.click(screen.getByRole('button', { name: 'Profil: Test User' }))
    expect(
      within(screen.getByRole('menu', { name: 'Profil' }))
        .getAllByRole('menuitem')
        .map((item) => item.textContent),
    ).toEqual(['Skift adgangskode', 'Log ud'])
  })
})

describe('settings menu', () => {
  it('lists only the settings pages that exist, in two groups', async () => {
    renderAt('/admin/organisation', userWith('ADMIN'))

    const menu = await screen.findByRole('navigation', { name: 'Indstillinger' })
    expect(
      within(menu)
        .getAllByRole('link')
        .map((link) => link.textContent),
    ).toEqual([
      'Afgrøder',
      'Kategorier og plantefamilier',
      'Sæsoner',
      'Kunder',
      'Beholdere',
      'Organisation',
      'Brugere',
    ])
    expect(within(menu).getByRole('link', { name: 'Organisation' })).toHaveAttribute(
      'aria-current',
      'page',
    )
  })
})
