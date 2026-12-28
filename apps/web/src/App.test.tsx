import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { createMemoryRouter, RouterProvider, useLocation } from 'react-router'
import type { ReactNode } from 'react'
import { describe, expect, it, vi } from 'vitest'
import App from './App'
import type { AuthApi, CurrentUser, LoginResult, Role } from './auth/authApi'
import { pageAccess, type ProtectedPath } from './auth/pageAccess'
import { paths, startPageFor } from './auth/startPage'
import type { UsersApi } from './users/usersApi'
import type { SeasonsApi } from './seasons/seasonsApi'
import type { OrganisationApi } from './organisation/organisationApi'
import type { CustomersApi } from './customers/customersApi'
import type { CropsApi } from './crops/cropsApi'
import type { WeighingsApi } from './weighing/weighingsApi'
import type { PricesApi } from './prices/pricesApi'
import type { ContainersApi } from './containers/containersApi'
import type { TodaysHarvestApi } from './todaysharvest/todaysHarvestApi'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function fakeAuthApi(overrides: Partial<AuthApi> = {}): AuthApi {
  return {
    currentUser: vi.fn(async () => null),
    logIn: vi.fn(async (): Promise<LoginResult> => ({ ok: false, reason: 'wrong-credentials' })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
    ...overrides,
  }
}

/** A data router with one route for the whole app, as in `main.tsx`. */
function renderInRouter(path: string, element: ReactNode) {
  const router = createMemoryRouter([{ path: '*', element }], { initialEntries: [path] })
  render(<RouterProvider router={router} />)
}

function renderAt(path: string, authApi: AuthApi) {
  renderInRouter(path, <App authApi={authApi} />)
}

/** "Log ud" is in the profile menu behind the user's initials (US-AU-05 AC1). */
async function logOutFromProfileMenu() {
  fireEvent.click(await screen.findByRole('button', { name: 'Profil: Test User' }))
  fireEvent.click(screen.getByRole('menuitem', { name: 'Log ud' }))
}

async function logInWith(email: string, password: string) {
  fireEvent.change(await screen.findByLabelText('E-mail'), { target: { value: email } })
  fireEvent.change(screen.getByLabelText('Adgangskode'), { target: { value: password } })
  fireEvent.click(screen.getByRole('button', { name: 'Log ind' }))
}

describe('login (US-AU-01)', () => {
  it('names the app Høst on the login page', async () => {
    renderAt('/login', fakeAuthApi())

    expect(await screen.findByRole('heading', { level: 1, name: 'Høst' })).toBeInTheDocument()
  })

  it('US-AU-05 AC6: says who to ask when the password is forgotten', async () => {
    renderAt('/login', fakeAuthApi())

    expect(
      await screen.findByText('Glemt adgangskode? Kontakt en administrator.'),
    ).toBeInTheDocument()
  })

  it('US-AU-05 AC5: the password on the login page can be shown, and is hidden when sent', async () => {
    renderAt('/login', fakeAuthApi())

    fireEvent.click(await screen.findByRole('button', { name: 'Vis adgangskode' }))
    expect(screen.getByLabelText('Adgangskode')).toHaveAttribute('type', 'text')

    await logInWith('test@example.com', 'wrong')
    expect(screen.getByLabelText('Adgangskode')).toHaveAttribute('type', 'password')
  })

  it('AC1: a gardener lands on the gardener start page after login', async () => {
    const authApi = fakeAuthApi({
      logIn: vi.fn(async () => ({ ok: true as const, user: userWith('GARDENER') })),
    })
    renderAt('/login', authApi)

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(authApi.logIn).toHaveBeenCalledWith('test@example.com', 'secret')
  })

  it('AC1: a kitchen user lands on the kitchen start page after login', async () => {
    const authApi = fakeAuthApi({
      logIn: vi.fn(async () => ({ ok: true as const, user: userWith('KITCHEN') })),
    })
    renderAt('/login', authApi)

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('heading', { name: 'Bestilling' })).toBeInTheDocument()
  })

  it('AC1: a user with a session goes straight to their start page', async () => {
    renderAt('/', fakeAuthApi({ currentUser: vi.fn(async () => userWith('ADMIN')) }))

    expect(await screen.findByRole('heading', { name: 'Indstillinger' })).toBeInTheDocument()
  })

  it('AC2: a wrong password shows a general error and clears the password', async () => {
    renderAt('/login', fakeAuthApi())

    await logInWith('test@example.com', 'wrong')

    expect(await screen.findByRole('alert')).toHaveTextContent('Forkert e-mail eller adgangskode.')
    expect(screen.getByLabelText('Adgangskode')).toHaveValue('')
  })

  it('AC3: a blocked login tells the user to wait', async () => {
    renderAt(
      '/login',
      fakeAuthApi({
        logIn: vi.fn(async () => ({ ok: false as const, reason: 'blocked' as const })),
      }),
    )

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'For mange forsøg. Vent et par minutter, og prøv igen.',
    )
  })

  it('shows a connection error when the API cannot be reached', async () => {
    renderAt(
      '/login',
      fakeAuthApi({
        logIn: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
      }),
    )

    await logInWith('test@example.com', 'secret')

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Der er ingen forbindelse til serveren.',
    )
  })

  it('#183 AC3: a login refused twice says that the password is not the reason', async () => {
    renderAt(
      '/login',
      fakeAuthApi({
        logIn: vi.fn(async () => ({ ok: false as const, reason: 'refused' as const })),
      }),
    )

    await logInWith('test@example.com', 'secret')

    const alert = await screen.findByRole('alert')
    expect(alert).toHaveTextContent(
      'Du blev ikke logget ind. Det skyldes ikke din adgangskode. Prøv igen.',
    )
    expect(alert).not.toHaveTextContent('forbindelse')
  })
})

describe('pressing Enter submits the login form (#83)', () => {
  it('AC1: Enter in the password field logs in as if "Log ind" was pressed', async () => {
    const user = userEvent.setup()
    const authApi = fakeAuthApi({
      logIn: vi.fn(async () => ({ ok: true as const, user: userWith('GARDENER') })),
    })
    renderAt('/login', authApi)

    await user.type(await screen.findByLabelText('E-mail'), 'test@example.com')
    await user.type(screen.getByLabelText('Adgangskode'), 'secret{Enter}')

    expect(await screen.findByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
    expect(authApi.logIn).toHaveBeenCalledWith('test@example.com', 'secret')
  })
})

describe('logout and protected pages (US-AU-01)', () => {
  it('AC4: logging out ends the session and returns to the login page', async () => {
    const authApi = fakeAuthApi({ currentUser: vi.fn(async () => userWith('GARDENER')) })
    renderAt('/gartner', authApi)

    await logOutFromProfileMenu()

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(authApi.logOut).toHaveBeenCalledOnce()
  })

  it('AC4: a protected page shows the login page without a session', async () => {
    renderAt('/gartner', fakeAuthApi())

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(screen.queryByRole('heading', { name: 'Dagens høst' })).not.toBeInTheDocument()
  })

  it('stays logged in and says so when the logout could not be confirmed', async () => {
    const authApi = fakeAuthApi({
      currentUser: vi.fn(async () => userWith('GARDENER')),
      logOut: vi.fn(async () => {
        throw new Error('offline')
      }),
    })
    // Dagens høst gets its data from fakes, so its own load cannot show a second alert (#149).
    renderInRouter(
      '/gartner',
      <App
        authApi={authApi}
        todaysHarvestApi={emptyTodaysHarvestApi}
        cropsApi={emptyCropsApi}
        customersApi={emptyCustomersApi}
        containersApi={emptyContainersApi}
      />,
    )

    await logOutFromProfileMenu()

    const message = await screen.findByText(/Du blev ikke logget ud/)
    expect(message.closest('[role="alert"]')).toBeInTheDocument()
    expect(screen.getByRole('heading', { name: 'Dagens høst' })).toBeInTheDocument()
  })
})

/** Shows the current path, so a test can see where a redirect ended. */
function CurrentPath() {
  return <output aria-label="Current path">{useLocation().pathname}</output>
}

const emptyUsersApi: UsersApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  changeRoles: vi.fn(),
  changeActive: vi.fn(),
  resetPassword: vi.fn(),
  linkToCustomer: vi.fn(),
}

const emptyCustomersApi: CustomersApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

const emptySeasonsApi: SeasonsApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  change: vi.fn(),
  remove: vi.fn(),
}

const emptyCropsApi: CropsApi = {
  listCrops: vi.fn(async () => ({ ok: true as const, value: [] })),
  createCrop: vi.fn(),
  changeCrop: vi.fn(),
  archiveCrop: vi.fn(),
  restoreCrop: vi.fn(),
  listCategories: vi.fn(async () => ({ ok: true as const, value: [] })),
  createCategory: vi.fn(),
  renameCategory: vi.fn(),
  listPlantFamilies: vi.fn(async () => ({ ok: true as const, value: [] })),
  createPlantFamily: vi.fn(),
  renamePlantFamily: vi.fn(),
}

const emptyContainersApi: ContainersApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  change: vi.fn(),
}

const emptyTodaysHarvestApi: TodaysHarvestApi = {
  onDay: vi.fn(async (day: string) => ({ ok: true as const, value: { day, lines: [] } })),
  setHarvested: vi.fn(),
  toWeigh: vi.fn(async () => ({ ok: true as const, value: [] })),
  weighLine: vi.fn(),
  setClosed: vi.fn(),
}

const emptyPricesApi: PricesApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  startPeriod: vi.fn(),
  changePrice: vi.fn(),
  remove: vi.fn(),
}

const emptyWeighingsApi: WeighingsApi = {
  onDay: vi.fn(async () => ({ ok: true as const, value: [] })),
  register: vi.fn(),
  missingPrices: vi.fn(async () => ({ ok: true as const, value: [] })),
  setFree: vi.fn(),
  useValidPrice: vi.fn(),
  correct: vi.fn(),
  remove: vi.fn(),
  restore: vi.fn(),
  history: vi.fn(async () => ({ ok: true as const, value: [] })),
}

const exampleOrganisationApi: OrganisationApi = {
  own: vi.fn(async () => ({ ok: true as const, value: { name: 'Example Farm' } })),
  changeOrganicCertNumber: vi.fn(),
}

function renderAs(user: CurrentUser, path: string) {
  renderInRouter(
    path,
    <>
      <App
        authApi={fakeAuthApi({ currentUser: vi.fn(async () => user) })}
        usersApi={emptyUsersApi}
        customersApi={emptyCustomersApi}
        seasonsApi={emptySeasonsApi}
        organisationApi={exampleOrganisationApi}
        cropsApi={emptyCropsApi}
        pricesApi={emptyPricesApi}
        weighingsApi={emptyWeighingsApi}
      />
      <CurrentPath />
    </>,
  )
}

/** Waits for the page's heading, then checks that the address matches it. */
async function expectPage(path: string, heading: string) {
  expect(await screen.findByRole('heading', { name: heading })).toBeInTheDocument()
  expect(screen.getByRole('status', { name: 'Current path' })).toHaveTextContent(
    new RegExp(`^${path}$`),
  )
}

/** The heading each page behind login shows, to see that the page itself is rendered. */
const headingOf: Record<ProtectedPath, string> = {
  [paths.changePassword]: 'Vælg din egen adgangskode',
  [paths.gardener]: 'Dagens høst',
  [paths.harvestPlan]: 'Høstliste',
  [paths.weighing]: 'Vejning',
  [paths.kitchen]: 'Bestilling',
  [paths.prices]: 'Priser',
  [paths.newPricePeriod]: 'Ny prisperiode',
  [paths.overview]: 'Overblik',
  [paths.monthlyStatement]: 'Overblik',
  [paths.harvestRecord]: 'Overblik',
  [paths.admin]: 'Brugere',
  [paths.containers]: 'Beholdere',
  [paths.customers]: 'Kunder',
  [paths.crops]: 'Afgrøder',
  [paths.cropGroups]: 'Kategorier og plantefamilier',
  [paths.seasons]: 'Sæsoner',
  [paths.organisation]: 'Organisation',
  [paths.noRole]: 'Ingen adgang',
}

const roleCases: { name: string; roles: Role[] }[] = [
  { name: 'GARDENER', roles: ['GARDENER'] },
  { name: 'KITCHEN', roles: ['KITCHEN'] },
  { name: 'ADMIN', roles: ['ADMIN'] },
  { name: 'GARDENER and ADMIN', roles: ['GARDENER', 'ADMIN'] },
  { name: 'no role', roles: [] },
]

describe('page access per role (US-AU-04, #84)', () => {
  it('AC1: a kitchen user opening /gartner is redirected to /koekken', async () => {
    renderAs(userWith('KITCHEN'), '/gartner')

    await expectPage('/koekken', 'Bestilling')
    expect(screen.queryByRole('heading', { name: 'Dagens høst' })).not.toBeInTheDocument()
  })

  it('AC2: every route behind login declares who may open it', () => {
    const behindLogin = Object.values(paths).filter((path) => path !== paths.login)

    expect(Object.keys(pageAccess).sort()).toEqual([...behindLogin].sort())
  })

  /**
   * Who may open each page, written out by hand instead of read from `pageAccess`, so a wrong rule
   * there fails the test. `/skift-adgangskode` is covered separately below.
   */
  const whoMayOpen: Record<Exclude<ProtectedPath, typeof paths.changePassword>, string[]> = {
    [paths.gardener]: ['GARDENER'],
    [paths.harvestPlan]: ['GARDENER'],
    // US-VE-01 AC8: only gardeners weigh.
    [paths.weighing]: ['GARDENER'],
    [paths.kitchen]: ['KITCHEN'],
    // US-PR-01 AC6: gardeners read the price list, administrators also change it.
    [paths.prices]: ['GARDENER', 'ADMIN'],
    // US-PR-06: only administrators start a new price period.
    [paths.newPricePeriod]: ['ADMIN'],
    // US-OV-01 AC6: only administrators see the overview.
    [paths.overview]: ['ADMIN'],
    // US-MO-01 AC8: only administrators see the monthly statement.
    [paths.monthlyStatement]: ['ADMIN'],
    // US-OV-05 AC4: only administrators see the harvest record.
    [paths.harvestRecord]: ['ADMIN'],
    [paths.admin]: ['ADMIN'],
    [paths.containers]: ['ADMIN'],
    [paths.customers]: ['ADMIN'],
    [paths.crops]: ['ADMIN'],
    [paths.cropGroups]: ['ADMIN'],
    [paths.seasons]: ['ADMIN'],
    [paths.organisation]: ['ADMIN'],
    [paths.noRole]: ['no role'],
  }
  const cases = (Object.keys(whoMayOpen) as (keyof typeof whoMayOpen)[]).flatMap((path) =>
    roleCases.map(({ name, roles }) => {
      // Several roles add up (ADR-0006).
      const allowed = (roles.length > 0 ? roles : [name]).some((role) =>
        whoMayOpen[path].includes(role),
      )
      return { path, name, roles, allowed, expected: allowed ? path : startPageFor(roles) }
    }),
  )

  it.each(cases)(
    'AC2: $name opening $path ends on $expected',
    async ({ path, roles, allowed, expected }) => {
      renderAs(userWith(...roles), path)

      await expectPage(expected, headingOf[expected as ProtectedPath])
      if (!allowed) {
        expect(screen.queryByRole('heading', { name: headingOf[path] })).not.toBeInTheDocument()
      }
    },
  )

  it.each(['/', '/admin/findes-ikke', '/priser/findes-ikke', '/overblik/findes-ikke'])(
    'AC3: a kitchen opening the unknown address %s ends on Bestilling',
    async (path) => {
      renderAs(userWith('KITCHEN'), path)

      await expectPage(paths.kitchen, 'Bestilling')
    },
  )

  it.each(roleCases.filter(({ roles }) => roles.length > 0))(
    'AC1 (#88): $name opening /ingen-adgang is redirected to their start page',
    async ({ roles }) => {
      renderAs(userWith(...roles), paths.noRole)

      const startPage = startPageFor(roles) as ProtectedPath
      await expectPage(startPage, headingOf[startPage])
      expect(screen.queryByRole('heading', { name: 'Ingen adgang' })).not.toBeInTheDocument()
    },
  )

  it('AC2 (#88): a user without roles sees /ingen-adgang', async () => {
    renderAs(userWith(), paths.noRole)

    await expectPage(paths.noRole, 'Ingen adgang')
  })

  it.each(roleCases)(
    'AC2: $name with a temporary password can open /skift-adgangskode',
    async ({ roles }) => {
      renderAs({ ...userWith(...roles), mustChangePassword: true }, paths.changePassword)

      await expectPage(paths.changePassword, headingOf[paths.changePassword])
    },
  )
})
