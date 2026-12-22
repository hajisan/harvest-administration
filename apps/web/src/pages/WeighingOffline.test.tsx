import { act, render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { IDBFactory, IDBObjectStore } from 'fake-indexeddb'
import { createMemoryRouter, RouterProvider } from 'react-router'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { ContainersApi } from '../containers/containersApi'
import type { CropsApi } from '../crops/cropsApi'
import type { CustomersApi } from '../customers/customersApi'
import { createDeviceStore } from '../offline/deviceStore'
import type { QueuedWeighing } from '../offline/queuedWeighing'
import type { OrganisationApi } from '../organisation/organisationApi'
import type { CustomerPricesApi } from '../prices/customerPricesApi'
import type { PricesApi } from '../prices/pricesApi'
import type {
  LineWeighingInput,
  ToWeighLine,
  TodaysHarvestApi,
} from '../todaysharvest/todaysHarvestApi'
import type { UnweighedLinesApi } from '../unweighedlines/unweighedLinesApi'
import type { Weighing, WeighingInput, WeighingsApi } from '../weighing/weighingsApi'

const TODAY = '2026-12-13'
const realPut = IDBObjectStore.prototype.put

const gardener: CurrentUser = {
  id: 'gardener-1',
  name: 'Test Gardener',
  email: 'gardener@example.com',
  roles: ['GARDENER'],
  mustChangePassword: false,
}
const colleague: CurrentUser = {
  ...gardener,
  id: 'gardener-2',
  name: 'Other Gardener',
  email: 'colleague@example.com',
}

function line(id: string, cropId: string, containerCount = 1): ToWeighLine {
  return {
    id,
    customerId: 'restaurant-a',
    cropId,
    deliveryDate: TODAY,
    containerCount,
    containerId: 'crate',
    state: 'NOT_WEIGHED',
    weighed: { numerator: 0, denominator: 1 },
    closed: false,
    weighings: [],
  }
}

/** The farm's server and its network: what is saved, who is logged in and what goes wrong. */
function farm(lines: ToWeighLine[] = []) {
  let session: CurrentUser | null = gardener
  let connected = true
  const saved = new Map<string, Weighing>()
  const refusals: number[] = []
  const noConnection = { ok: false as const, reason: 'unavailable' as const }

  function read<T>(value: () => T) {
    return async () => {
      if (!connected) return noConnection
      if (!session) return { ok: false as const, reason: 'session-ended' as const }
      return { ok: true as const, value: value() }
    }
  }

  function refused() {
    const status = refusals.shift()
    if (!status) return null
    const reasons: Record<number, string> = { 400: 'invalid', 403: 'forbidden', 404: 'not-found' }
    return { ok: false as const, reason: (reasons[status] ?? 'unavailable') as never, status }
  }

  function save(input: WeighingInput, fixed: boolean): Weighing {
    const tare = input.containerId === 'crate' ? 900 * (input.containerCount ?? 0) : 0
    const weighing: Weighing = saved.get(input.idempotencyKey) ?? {
      id: `saved-${saved.size + 1}`,
      cropId: input.cropId,
      customerId: input.customerId,
      weighedOn: input.weighedOn ?? TODAY,
      containerId: input.containerId,
      containerCount: input.containerCount ?? 0,
      tareGramsEach: input.containerId ? 900 : 0,
      grossGrams: input.grossGrams,
      netGrams: input.grossGrams - tare,
      priceStatus: 'PRICED',
      pricePerKg: 40,
      amount: 10,
      createdAt: `${TODAY}T10:00:00Z`,
      registeredAt: input.registeredAt ?? `${TODAY}T10:00:00Z`,
      cropAndCustomerFixed: fixed,
    }
    saved.set(input.idempotencyKey, weighing)
    return weighing
  }

  const register = vi.fn(async (input: WeighingInput) => {
    if (!connected) return noConnection
    if (!session) return { ok: false as const, reason: 'session-ended' as const, status: 401 }
    return refused() ?? { ok: true as const, value: save(input, false) }
  })
  const weighLine = vi.fn(async (id: string, input: LineWeighingInput) => {
    if (!connected) return noConnection
    if (!session) return { ok: false as const, reason: 'session-ended' as const, status: 401 }
    const failure = refused()
    if (failure) return failure
    const ordered = lines.find((each) => each.id === id)!
    if (ordered.state === 'WEIGHED' && !saved.has(input.idempotencyKey)) {
      return { ok: false as const, reason: 'line-weighed' as const, status: 409 }
    }
    const weighing = save(
      { ...input, cropId: ordered.cropId, customerId: ordered.customerId },
      true,
    )
    ordered.weighed = {
      numerator: ordered.weighed.numerator + (input.containerCount ?? 0),
      denominator: 1,
    }
    ordered.weighings = [...ordered.weighings, { ...weighing }]
    ordered.state =
      ordered.weighed.numerator >= ordered.containerCount ? 'WEIGHED' : 'PARTLY_WEIGHED'
    return { ok: true as const, value: { weighing, line: { ...ordered } } }
  })
  const correct = vi.fn<WeighingsApi['correct']>()

  const authApi: AuthApi = {
    currentUser: vi.fn(async () => (connected ? session : ('unreachable' as const))),
    logIn: vi.fn(async (email: string) => {
      session = email === colleague.email ? colleague : gardener
      return { ok: true as const, user: session }
    }),
    changePassword: vi.fn<AuthApi['changePassword']>(),
    logOut: vi.fn(async () => {
      if (!connected) throw new Error('no connection')
      session = null
    }),
  }
  const weighingsApi: WeighingsApi = {
    onDay: vi.fn(read(() => [...saved.values()].filter((each) => each.weighedOn === TODAY))),
    register,
    correct,
    missingPrices: vi.fn(),
    setFree: vi.fn(),
    useValidPrice: vi.fn(),
    remove: vi.fn(async () => ({ ok: true as const, value: null })),
    restore: vi.fn(),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
  }
  const todaysHarvestApi: TodaysHarvestApi = {
    onDay: vi.fn(read(() => ({ day: TODAY, lines: [] }))),
    setHarvested: vi.fn(),
    toWeigh: vi.fn(read(() => lines.filter((each) => each.state !== 'WEIGHED'))),
    weighLine,
    setClosed: vi.fn(),
  }
  const crop = (id: string, name: string) => ({
    id,
    name,
    categoryId: 'leaves',
    containerIds: [],
    archived: false,
  })
  const customer = { invoiced: true, archived: false, deliveryFeeApplies: false }
  const apis = {
    authApi,
    weighingsApi,
    todaysHarvestApi,
    cropsApi: {
      listCrops: vi.fn(
        read(() => [crop('spinach', 'Spinat'), crop('kale', 'Grønkål'), crop('beet', 'Rødbede')]),
      ),
      listCategories: vi.fn(read(() => [{ id: 'leaves', name: 'Blade' }])),
      listPlantFamilies: vi.fn(read(() => [])),
    } as unknown as CropsApi,
    customersApi: {
      list: vi.fn(
        read(() => [
          { ...customer, id: 'restaurant-a', name: 'Restaurant A', tagColour: 'BLAABAER' },
          { ...customer, id: 'restaurant-b', name: 'Restaurant B', tagColour: 'HINDBAER' },
        ]),
      ),
    } as unknown as CustomersApi,
    containersApi: {
      list: vi.fn(read(() => [{ id: 'crate', name: 'Kasse', icon: 'CRATE', tareGrams: 900 }])),
    } as unknown as ContainersApi,
    organisationApi: {
      own: vi.fn(read(() => ({ name: 'Example Farm' }))),
    } as unknown as OrganisationApi,
    pricesApi: { list: vi.fn(read(() => [])) } as unknown as PricesApi,
    customerPricesApi: { list: vi.fn(read(() => [])) } as unknown as CustomerPricesApi,
    unweighedLinesApi: {
      registeredOn: vi.fn(read(() => [])),
    } as unknown as UnweighedLinesApi,
  }
  return {
    apis,
    register,
    weighLine,
    correct,
    saved,
    refusals,
    logIn: (user: CurrentUser | null) => (session = user),
    /** The device shows bars, but nothing gets through. */
    loseData: () => (connected = false),
    restoreData: () => (connected = true),
    /** The network is gone, and the browser says so. */
    async disconnect() {
      connected = false
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(false)
      await act(async () => {
        window.dispatchEvent(new Event('offline'))
      })
    },
    async reconnect() {
      connected = true
      vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
      await act(async () => {
        window.dispatchEvent(new Event('online'))
      })
    },
  }
}

let factory: IDBFactory
beforeEach(() => {
  factory = new IDBFactory()
})
afterEach(() => {
  vi.unstubAllGlobals()
  vi.restoreAllMocks()
})

/** Opens the app on this device, which keeps what an earlier visit stored. */
function open(at: ReturnType<typeof farm>, path = '/vejning') {
  const router = createMemoryRouter(
    [
      {
        path: '*',
        element: (
          <App
            {...at.apis}
            store={createDeviceStore(factory)}
            weighingToday={TODAY}
            todaysHarvestToday={TODAY}
          />
        ),
      },
    ],
    { initialEntries: [path] },
  )
  return render(<RouterProvider router={router} />)
}

async function put(...entries: Partial<QueuedWeighing>[]) {
  const store = createDeviceStore(factory)
  for (const [index, entry] of entries.entries()) {
    await store.add({
      key: `key-${index}`,
      owner: { id: gardener.id, name: gardener.name },
      registeredAt: `${TODAY}T09:41:00Z`,
      weighedOn: TODAY,
      cropId: 'spinach',
      customerId: 'restaurant-a',
      grossGrams: 500,
      tareGramsEach: 0,
      attempted: false,
      serverErrors: 0,
      ...entry,
    })
  }
}

async function type(digits: string) {
  const keypad = screen.getByRole('group', { name: 'Taltastatur' })
  for (const digit of digits) {
    await userEvent.click(within(keypad).getByRole('button', { name: digit }))
  }
}

async function save(customer = 'Restaurant A') {
  await userEvent.click(screen.getByRole('button', { name: `Gem vejning til ${customer}` }))
}

async function weigh(cropName: string, digits: string) {
  await userEvent.click(
    within(await screen.findByRole('list', { name: 'Ikke vejet' })).getByRole('button', {
      name: new RegExp(cropName),
    }),
  )
  await type(digits)
  await save()
}

const weighedToday = () => screen.getByRole('list', { name: 'Vejet i dag' })
const waitingRows = () => within(weighedToday()).queryAllByText('venter')
const weight = () => screen.getByRole('textbox', { name: 'Tast bruttovægt' })
const pill = (name: string | RegExp) => screen.findByRole('button', { name })

describe('weighing without a connection (US-OF-02)', () => {
  it('AC1, AC9 and AC10: lines weighed one after another each wait, and the app says it is offline and how many', async () => {
    const at = farm([line('l1', 'spinach'), line('l2', 'kale'), line('l3', 'beet')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()

    await weigh('Spinat', '1900')
    await waitFor(() => expect(waitingRows()).toHaveLength(1))
    expect(
      await screen.findByText('1.000 g spinat til Restaurant A er gemt, venter'),
    ).toBeInTheDocument()
    await weigh('Grønkål', '2000')
    await waitFor(() => expect(waitingRows()).toHaveLength(2))
    await weigh('Rødbede', '2100')
    await waitFor(() => expect(waitingRows()).toHaveLength(3))

    expect(screen.getByText('Ingen høstede varer venter på vejning.')).toBeInTheDocument()
    const status = await pill('Ingen forbindelse. 3 ændringer venter og sendes automatisk.')
    expect(status).toHaveTextContent('Offline, 3 venter')
    expect(status).toHaveClass('hv-sync-offline')
    expect(at.saved.size).toBe(0)
  })

  it('says in whose name it weighs while it is offline, and only then', async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    expect(screen.queryByText(/Du vejer som/)).not.toBeInTheDocument()

    await at.disconnect()
    expect((await screen.findByText(/Du vejer som/)).closest('[role=status]')).toHaveTextContent(
      'Offline. Du vejer som Test Gardener.',
    )

    await at.reconnect()
    await waitFor(() => expect(screen.queryByText(/Du vejer som/)).not.toBeInTheDocument())
  })

  it('AC1: bars on the device but nothing gets through is offline too', async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    at.loseData()
    await weigh('Spinat', '1900')

    await pill('Ingen forbindelse. 1 ændring venter og sendes automatisk.')
    expect(waitingRows()).toHaveLength(1)
  })

  it('AC2: when the connection returns they are sent by themselves, once each', async () => {
    const at = farm([line('l1', 'spinach'), line('l2', 'kale')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()
    await weigh('Spinat', '1900')
    await weigh('Grønkål', '2000')
    await pill(/^Ingen forbindelse\. 2 ændringer/)

    await at.reconnect()

    expect(await pill('Forbundet. Alt er sendt.')).toHaveTextContent('Alt sendt')
    expect(waitingRows()).toHaveLength(0)
    expect(within(weighedToday()).getAllByRole('button')).toHaveLength(2)
    expect(at.saved.size).toBe(2)
  })

  it('AC1 and AC2: closed and opened again, the waiting weighings are still there and are sent', async () => {
    await put({ grossGrams: 500 }, { grossGrams: 600, cropId: 'kale' })
    const at = farm()
    open(at)

    await waitFor(() => expect(at.saved.size).toBe(2))
    await pill('Forbundet. Alt er sendt.')
    const rows = within(weighedToday())
    expect(rows.getByText('500 g')).toBeInTheDocument()
    expect(rows.getByText('600 g')).toBeInTheDocument()
  })

  it('with a connection it is saved the same way, and the toast does not say it waits', async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await weigh('Spinat', '1900')

    expect(await screen.findByText('1.000 g spinat til Restaurant A er gemt')).toBeInTheDocument()
    await waitFor(() => expect(at.saved.size).toBe(1))
    expect(at.weighLine).toHaveBeenCalledWith(
      'l1',
      expect.objectContaining({ registeredAt: expect.stringMatching(/Z$/) }),
      gardener.id,
    )
  })

  it('a waiting weighing counts on its line, so what is left is right without the server', async () => {
    const at = farm([line('l1', 'spinach', 3)])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()
    await userEvent.click(screen.getByRole('button', { name: 'Færre' }))
    await type('3000')
    await save()

    expect(await screen.findByText('Vejet 2 af 3')).toBeInTheDocument()
    // Closing the line needs the server to know the weighing.
    expect(screen.queryByRole('button', { name: 'Afslut linjen' })).not.toBeInTheDocument()
    expect(weight()).toHaveTextContent(/^g$/)
  })

  it('on a phone the pill is short', async () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    await put({})
    const at = farm()
    open(at)
    expect(await pill('Forbundet. Alt er sendt.')).toHaveTextContent('Sendt')

    await at.disconnect()
    await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ny vejning uden bestilling' }))
    await userEvent.selectOptions(screen.getByLabelText('Afgrøde'), 'Spinat')
    await userEvent.click(screen.getByRole('radio', { name: 'Restaurant A' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start vejning' }))
    await type('500')
    await save()

    const status = await pill(/^Ingen forbindelse\. 1 ændring venter/)
    expect(status).toHaveTextContent('1 venter')
    expect(status).toHaveClass('hv-sync-offline')
  })

  it('AC11: weighings from earlier days have their own group until they are sent', async () => {
    await put({ weighedOn: '2026-12-10', registeredAt: '2026-12-10T09:00:00Z' })
    const at = farm()
    at.refusals.push(500)
    open(at)

    const group = await screen.findByRole('list', { name: 'Venter fra tidligere dage' })
    expect(within(group).getByText('Tor. 10. dec.')).toBeInTheDocument()
    await waitFor(() =>
      expect(at.register).toHaveBeenCalledWith(
        expect.objectContaining({
          weighedOn: '2026-12-10',
          registeredAt: '2026-12-10T09:00:00Z',
        }),
        gardener.id,
      ),
    )
  })
})

describe('a rejected weighing (US-OF-02 AC3)', () => {
  const toCorrect = () => screen.findByRole('list', { name: 'Skal rettes' })

  it('is on top with the reason, and is sent when it is corrected', async () => {
    await put({ grossGrams: 500 })
    const at = farm()
    at.refusals.push(400)
    open(at)
    const group = await toCorrect()
    expect(
      within(group).getByText('Tallene blev afvist. Tjek vægt, beholder og antal.'),
    ).toBeInTheDocument()

    await userEvent.click(within(group).getByRole('button', { name: /^Ret spinat/i }))
    // It does not wait to be sent: it is sent when it has been corrected.
    expect(screen.getByText(/^Til Restaurant A, vejet \d\d\.\d\d$/)).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Ryd' }))
    await type('700')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))

    await waitFor(() => expect([...at.saved.values()][0]?.grossGrams).toBe(700))
    expect(screen.queryByRole('list', { name: 'Skal rettes' })).not.toBeInTheDocument()
    expect(within(weighedToday()).getByText('700 g')).toBeInTheDocument()
  })

  it('on a line the kitchen cancelled is saved as a weighing without an order', async () => {
    await put({ orderLineId: 'gone' })
    const at = farm()
    at.refusals.push(404)
    open(at)
    await userEvent.click(within(await toCorrect()).getByRole('button', { name: /^Ret spinat/i }))

    await userEvent.click(screen.getByRole('button', { name: 'Gem som vejning uden bestilling' }))

    await waitFor(() => expect(at.saved.size).toBe(1))
    expect(at.register).toHaveBeenCalledWith(
      expect.objectContaining({ idempotencyKey: 'key-0', cropId: 'spinach' }),
      gardener.id,
    )
  })

  it('500 five times: «Serveren kunne ikke gemme den», and it can be sent again', async () => {
    await put({ serverErrors: 4 })
    const at = farm()
    at.refusals.push(500)
    open(at)
    const group = await toCorrect()
    expect(within(group).getByText('Serveren kunne ikke gemme den.')).toBeInTheDocument()

    await userEvent.click(within(group).getByRole('button', { name: /^Ret spinat/i }))
    await userEvent.click(screen.getByRole('button', { name: 'Send igen' }))

    await waitFor(() => expect(at.saved.size).toBe(1))
  })

  it('is not lost when the gardener is on another page when the server answers', async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    let answer: () => void = () => {}
    at.weighLine.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ ok: false, reason: 'invalid' as never, status: 400 })
        }),
    )
    await weigh('Spinat', '1900')
    await userEvent.click(screen.getByRole('link', { name: 'Priser' }))
    await waitFor(() => expect(at.weighLine).toHaveBeenCalled())
    await act(async () => answer())

    await userEvent.click(await pill('Forbundet. 1 ændring venter på at blive sendt.'))
    expect(within(await toCorrect()).getByText(/Tallene blev afvist/)).toBeInTheDocument()
  })
})

describe('the line is already weighed in full (US-OF-02 AC12)', () => {
  const onLine: Partial<QueuedWeighing> = {
    orderLineId: 'l1',
    containerId: 'crate',
    containerCount: 1,
    tareGramsEach: 900,
    grossGrams: 1_900,
  }

  /** Another device weighs the line, at 10.45 with 1.100 g net. This device is not told. */
  async function weighedOnAnotherDevice(at: ReturnType<typeof farm>) {
    await at.weighLine('l1', {
      idempotencyKey: 'other-device',
      registeredAt: `${TODAY}T09:45:00Z`,
      containerId: 'crate',
      containerCount: 1,
      grossGrams: 2_000,
    })
  }

  async function openRejected() {
    const group = await screen.findByRole('list', { name: 'Skal rettes' })
    expect(within(group).getByText('Linjen er allerede vejet færdig.')).toBeInTheDocument()
    await userEvent.click(within(group).getByRole('button', { name: /^Ret spinat/i }))
  }

  it('on the same device: the first gardener is told when they log in, and nothing is counted twice', async () => {
    const at = farm([line('l1', 'spinach')])
    await put({ ...onLine, owner: { id: colleague.id, name: colleague.name } })
    open(at)
    await screen.findByText(/^1 vejning fra Other Gardener venter/)
    await weigh('Spinat', '2000')
    await waitFor(() => expect(at.saved.size).toBe(1))

    await userEvent.click(screen.getByRole('button', { name: /^Profil/ }))
    await userEvent.click(await screen.findByRole('menuitem', { name: 'Log ud' }))
    await userEvent.type(await screen.findByLabelText('E-mail'), colleague.email)
    await userEvent.type(screen.getByLabelText('Adgangskode'), 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Log ind' }))
    await userEvent.click(await screen.findByRole('link', { name: 'Vejning' }))

    await openRejected()
    expect(await screen.findByText(/Vejet i dag: 1\.100 g kl\. \d\d\.\d\d\.$/)).toBeInTheDocument()
    expect(at.saved.size).toBe(1)
  })

  it("on two devices: the day's weighings are read again, so the one that is the reason is shown", async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()
    await weigh('Spinat', '1900')
    at.restoreData()
    await weighedOnAnotherDevice(at)

    await at.reconnect()

    await openRejected()
    expect(await screen.findByText(/Vejet i dag: 1\.100 g kl\. 10\.45\.$/)).toBeInTheDocument()
    expect(weighedToday()).toHaveTextContent('1.100 g')
    expect(screen.queryByText(/kan være gammel/)).not.toBeInTheDocument()
  })

  it('says that the list may be old when it cannot be read again', async () => {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()
    await weigh('Spinat', '1900')
    at.restoreData()
    await weighedOnAnotherDevice(at)
    at.apis.weighingsApi.onDay = vi.fn()
    vi.mocked(at.apis.weighingsApi.onDay).mockResolvedValue({ ok: false, reason: 'unavailable' })

    await at.reconnect()

    await openRejected()
    expect(
      await screen.findByText(
        'Linjen er allerede vejet færdig. Dagens vejninger kunne ikke hentes, så listen kan være gammel.',
      ),
    ).toBeInTheDocument()
  })

  it('is saved as a weighing without an order when it is another harvest', async () => {
    const at = farm([line('l1', 'spinach')])
    await weighedOnAnotherDevice(at)
    await put(onLine)
    open(at)
    await openRejected()

    await userEvent.click(screen.getByRole('button', { name: 'Gem som vejning uden bestilling' }))

    await waitFor(() => expect(at.saved.size).toBe(2))
    expect(at.register).toHaveBeenCalledTimes(1)
  })
})

describe('a waiting weighing is corrected and deleted on the device (US-OF-02)', () => {
  async function waiting() {
    const at = farm([line('l1', 'spinach')])
    open(at)
    await screen.findByRole('list', { name: 'Ikke vejet' })
    await at.disconnect()
    await weigh('Spinat', '1900')
    await waitFor(() => expect(waitingRows()).toHaveLength(1))
    await userEvent.click(
      within(weighedToday()).getByRole('button', { name: /^Ret spinat .*venter$/i }),
    )
    return at
  }

  it('a new weight is what the server gets', async () => {
    const at = await waiting()
    await userEvent.click(screen.getByRole('button', { name: 'Ryd' }))
    await type('2400')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))
    expect(await within(weighedToday()).findByText('1.500 g')).toBeInTheDocument()

    await at.reconnect()

    await waitFor(() => expect([...at.saved.values()].map((w) => w.netGrams)).toEqual([1500]))
  })

  it('deleted, it is never sent, and «Fortryd» brings it back', async () => {
    const at = await waiting()
    await userEvent.click(screen.getByRole('button', { name: 'Slet vejning' }))
    await userEvent.click(
      within(screen.getByRole('dialog', { name: 'Slet vejning?' })).getByRole('button', {
        name: 'Slet vejning',
      }),
    )
    await waitFor(() => expect(waitingRows()).toHaveLength(0))

    await userEvent.click(await screen.findByRole('button', { name: 'Fortryd' }))
    await waitFor(() => expect(waitingRows()).toHaveLength(1))
    await at.reconnect()
    await waitFor(() => expect(at.saved.size).toBe(1))
  })
})

describe('typed but not saved (US-OF-02)', () => {
  it('stays when another line is opened and the gardener comes back', async () => {
    const at = farm([line('l1', 'spinach'), line('l2', 'kale')])
    open(at)
    const list = await screen.findByRole('list', { name: 'Ikke vejet' })
    await userEvent.click(within(list).getByRole('button', { name: /Spinat/ }))
    await type('123')
    await userEvent.click(within(list).getByRole('button', { name: /Grønkål/ }))
    expect(weight()).toHaveTextContent(/^g$/)

    await userEvent.click(within(list).getByRole('button', { name: /Spinat/ }))
    expect(weight()).toHaveTextContent('123')
  })

  it('stays when the gardener looks at another page', async () => {
    const at = farm()
    await put({ grossGrams: 500 })
    open(at)
    await userEvent.click(
      await within(await screen.findByRole('list', { name: 'Vejet i dag' })).findByRole('button', {
        name: /^Ret spinat til Restaurant A, vejet \d\d\.\d\d$/i,
      }),
    )
    await type('1')
    await userEvent.click(screen.getByRole('link', { name: 'Priser' }))
    await userEvent.click(screen.getByRole('link', { name: 'Vejning' }))
    await userEvent.click(
      within(await screen.findByRole('list', { name: 'Vejet i dag' })).getByRole('button', {
        name: /^Ret spinat/i,
      }),
    )
    expect(weight()).toHaveTextContent('5.001')
  })

  it('a correction refused after the gardener left the page is told on the page they are on', async () => {
    const at = farm()
    await put({ grossGrams: 500 })
    open(at)
    await userEvent.click(
      await within(await screen.findByRole('list', { name: 'Vejet i dag' })).findByRole('button', {
        name: /^Ret spinat til Restaurant A, vejet \d\d\.\d\d$/i,
      }),
    )
    let answer: () => void = () => {}
    at.correct.mockImplementationOnce(
      () =>
        new Promise((resolve) => {
          answer = () => resolve({ ok: false, reason: 'conflict' })
        }),
    )
    await type('1')
    await userEvent.click(screen.getByRole('button', { name: 'Gem ændring' }))
    await userEvent.click(screen.getByRole('link', { name: 'Priser' }))
    await act(async () => answer())

    expect(await screen.findByRole('alert')).toHaveTextContent(/^Ændringen er ikke gemt\./)
    await userEvent.click(screen.getByRole('button', { name: 'Luk besked' }))
    expect(screen.queryByText(/^Ændringen er ikke gemt\./)).not.toBeInTheDocument()
  })
})

describe('the session and the user (US-OF-02 AC4)', () => {
  it('an ended session asks to log in again, and after the login everything is sent and what was typed is there', async () => {
    const at = farm([line('l1', 'spinach'), line('l2', 'kale')])
    open(at)
    const list = await screen.findByRole('list', { name: 'Ikke vejet' })
    await userEvent.click(within(list).getByRole('button', { name: /Grønkål/ }))
    await type('77')
    at.logIn(null)
    await weigh('Spinat', '1900')

    const dialog = await screen.findByRole('alertdialog', { name: 'Du er logget ud' })
    expect(dialog).toHaveTextContent(
      '1 vejning er gemt på enheden og sendes, når du er logget ind.',
    )
    expect(at.saved.size).toBe(0)
    await userEvent.click(within(dialog).getByRole('button', { name: 'Log ind igen' }))
    await userEvent.type(await screen.findByLabelText('E-mail'), gardener.email)
    await userEvent.type(screen.getByLabelText('Adgangskode'), 'password')
    await userEvent.click(screen.getByRole('button', { name: 'Log ind' }))

    await waitFor(() => expect(at.saved.size).toBe(1))
    await userEvent.click(await screen.findByRole('link', { name: 'Vejning' }))
    await userEvent.click(
      within(await screen.findByRole('list', { name: 'Ikke vejet' })).getByRole('button', {
        name: /Grønkål/,
      }),
    )
    expect(weight()).toHaveTextContent('77')
  })

  /** A colleague's weighings, the first at 10.00 and one minute between them. */
  async function putColleagues(count: number, change: Partial<QueuedWeighing> = {}) {
    await put(
      ...Array.from({ length: count }, (_, i) => ({
        owner: { id: colleague.id, name: colleague.name },
        registeredAt: `${TODAY}T09:0${i}:00Z`,
        grossGrams: (i + 1) * 100,
        ...change,
      })),
    )
  }

  const colleaguesBanner = async () =>
    (await screen.findByText(/fra Other Gardener venter/)).closest<HTMLElement>('[role=status]')!

  it("another user's weighing is not sent, and Vejning says whose it is and what it is", async () => {
    await putColleagues(1)
    const at = farm()
    open(at)

    await waitFor(async () =>
      expect(await colleaguesBanner()).toHaveTextContent(
        /^1 vejning fra Other Gardener venter på enheden: Spinat til Restaurant A, 100 g, kl\. 10\.00\. Den sendes, når Other Gardener logger ind her\.$/,
      ),
    )
    expect(at.register).not.toHaveBeenCalled()
    expect(waitingRows()).toHaveLength(0)
    await pill('Forbundet. Alt er sendt.')
  })

  it("several of another user's weighings: at most three, the newest first, and how many more", async () => {
    await putColleagues(5)
    open(farm())

    const lines = await screen.findAllByText(/^Spinat til Restaurant A, \d+ g, kl\. /)
    expect(lines.map((each) => each.textContent)).toEqual([
      'Spinat til Restaurant A, 500 g, kl. 10.04',
      'Spinat til Restaurant A, 400 g, kl. 10.03',
      'Spinat til Restaurant A, 300 g, kl. 10.02',
    ])
    const banner = await colleaguesBanner()
    expect(
      within(banner).getByText('5 vejninger fra Other Gardener venter på enheden.').tagName,
    ).toBe('B')
    expect(banner).toHaveTextContent('De sendes, når Other Gardener logger ind her.')
    expect(within(banner).getByText('og 2 mere')).toBeInTheDocument()
  })

  it('three of them are all shown, and nothing about more', async () => {
    await putColleagues(3)
    open(farm())

    expect(await screen.findAllByText(/^Spinat til Restaurant A, \d+ g, kl\. /)).toHaveLength(3)
    expect(screen.queryByText(/^og \d+ mere$/)).not.toBeInTheDocument()
  })

  it('only the number is shown when a crop is not known here, and one deleted meanwhile is left out', async () => {
    await put(
      { owner: { id: colleague.id, name: colleague.name }, cropId: 'another-farm' },
      { owner: { id: colleague.id, name: colleague.name }, attempted: true, deleted: true },
    )
    open(farm([line('l1', 'spinach')]))
    // The crops are known when the line is shown.
    await screen.findByRole('list', { name: 'Ikke vejet' })

    expect(await colleaguesBanner()).toHaveTextContent(
      /^1 vejning fra Other Gardener venter på enheden\. Den sendes, når Other Gardener logger ind her\.$/,
    )
  })

  it('a role taken away stops the queue, and the gardener sees why', async () => {
    await put({})
    const at = farm()
    at.refusals.push(403, 403)
    at.apis.authApi.currentUser = vi
      .fn()
      .mockResolvedValueOnce(gardener)
      .mockResolvedValue({ ...gardener, roles: ['KITCHEN'] })
    open(at)

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'Vejningerne kan ikke sendes, fordi du ikke længere har rollen Gartner. De bliver på enheden.',
    )
  })
})

describe('the app opened without a connection (US-OF-02)', () => {
  it('Vejning opens with its latest list, and a weighing made there is sent later', async () => {
    const at = farm([line('l1', 'spinach')])
    const visit = open(at)
    await weigh('Spinat', '1900')
    await pill('Forbundet. Alt er sendt.')
    await waitFor(() => expect(at.saved.size).toBe(1))
    await within(weighedToday()).findByText('1.000 g')
    // Give the device time to store the list before the app is closed.
    await waitFor(async () =>
      expect(JSON.stringify(await createDeviceStore(factory).recall('vejning'))).toContain(
        'saved-1',
      ),
    )
    visit.unmount()

    await at.disconnect()
    open(at)
    expect(await screen.findByRole('list', { name: 'Vejet i dag' })).toHaveTextContent('1.000 g')
    expect(screen.queryByRole('alert')).not.toBeInTheDocument()
    expect(screen.getByText(/Du vejer som Test Gardener\./)).toBeInTheDocument()
    await userEvent.click(await screen.findByRole('button', { name: 'Tilføj' }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Ny vejning uden bestilling' }))
    await userEvent.selectOptions(screen.getByLabelText('Afgrøde'), 'Rødbede')
    await userEvent.click(screen.getByRole('radio', { name: 'Restaurant B' }))
    await userEvent.click(screen.getByRole('button', { name: 'Start vejning' }))
    await type('800')
    await save('Restaurant B')
    await waitFor(() => expect(waitingRows()).toHaveLength(1))

    await at.reconnect()

    await pill('Forbundet. Alt er sendt.')
    expect(at.saved.size).toBe(2)
    expect(within(weighedToday()).getAllByRole('button')).toHaveLength(2)
  })

  it("shows the farm's name when the connection returns", async () => {
    const at = farm()
    open(at).unmount()
    await waitFor(async () => expect(await createDeviceStore(factory).recall('user')).toBeDefined())
    await at.disconnect()
    open(at)
    await screen.findByRole('main')
    await at.reconnect()

    expect(await screen.findByText('Example Farm')).toBeInTheDocument()
  })

  it('keeps no price, e-mail or password on the device', async () => {
    const at = farm()
    await put({ grossGrams: 500 })
    open(at)
    await within(await screen.findByRole('list', { name: 'Vejet i dag' })).findByText('500 g')
    const store = createDeviceStore(factory)
    await waitFor(async () =>
      expect(JSON.stringify(await store.recall('vejning'))).toContain('saved-1'),
    )

    const kept = JSON.stringify([await store.recall('vejning'), await store.recall('user')])
    expect(kept).not.toMatch(/pricePerKg|@|password"/i)
    expect(kept).not.toContain('"amount":10')
  })

  it('without an earlier login on the device it shows the login page', async () => {
    const at = farm()
    await at.disconnect()
    open(at)

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
  })

  it('a session the server has ended does not open offline afterwards', async () => {
    const at = farm()
    open(at).unmount()
    await waitFor(async () => expect(await createDeviceStore(factory).recall('user')).toBeDefined())
    at.logIn(null)
    const second = open(at)
    await screen.findByRole('button', { name: 'Log ind' })
    second.unmount()

    await at.disconnect()
    open(at)
    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
  })

  it('opened offline with a session that has ended, the gardener logs in before anything is sent', async () => {
    const at = farm()
    open(at).unmount()
    await waitFor(async () => expect(await createDeviceStore(factory).recall('user')).toBeDefined())
    await put({})
    await at.disconnect()
    at.logIn(null)
    open(at)
    await screen.findByRole('main')
    await at.reconnect()

    expect(await screen.findByRole('alertdialog', { name: 'Du er logget ud' })).toBeInTheDocument()
    expect(at.saved.size).toBe(0)
  })
})

describe('logging out with weighings on the device (US-OF-02)', () => {
  async function logOut() {
    await userEvent.click(await screen.findByRole('button', { name: /^Profil/ }))
    await userEvent.click(screen.getByRole('menuitem', { name: 'Log ud' }))
  }

  it('sends them first, and then logs out without asking', async () => {
    const at = farm()
    open(at)
    await screen.findByRole('list', { name: 'Vejet i dag' })
    at.loseData()
    await put({})
    await userEvent.click(await pill(/^Forbundet|^Ingen/))
    await pill('Ingen forbindelse. 1 ændring venter og sendes automatisk.')
    vi.spyOn(navigator, 'onLine', 'get').mockReturnValue(true)
    at.restoreData()

    await logOut()

    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    expect(at.saved.size).toBe(1)
  })

  it('asks when something cannot be sent, and «Log ud» keeps it on the device until the next login', async () => {
    await put({ rejection: 'too-old' })
    const at = farm()
    open(at)
    await screen.findByRole('list', { name: 'Skal rettes' })

    await logOut()
    const dialog = await screen.findByRole('alertdialog', { name: '1 vejning er ikke sendt' })
    expect(dialog).toHaveTextContent('Den bliver på enheden, til du logger ind her igen.')
    await userEvent.click(within(dialog).getByRole('button', { name: 'Bliv logget ind' }))
    expect(at.apis.authApi.logOut).not.toHaveBeenCalled()

    await logOut()
    await userEvent.click(
      within(await screen.findByRole('alertdialog')).getByRole('button', { name: 'Log ud' }),
    )
    expect(await screen.findByRole('button', { name: 'Log ind' })).toBeInTheDocument()
    const store = createDeviceStore(factory)
    expect(await store.list()).toHaveLength(1)
    await waitFor(async () => {
      expect(await store.recall('user')).toBeUndefined()
      expect(await store.recall('vejning')).toBeUndefined()
    })
  })
})

describe('changing the password with weighings on the device (US-AU-05)', () => {
  async function changePassword(current: string) {
    await userEvent.type(await screen.findByLabelText(current), 'old-password')
    await userEvent.type(screen.getByLabelText('Ny adgangskode'), 'new-password')
    await userEvent.type(screen.getByLabelText('Gentag ny adgangskode'), 'new-password')
    await userEvent.click(screen.getByRole('button', { name: /^(Skift adgangskode|Gem og)/ }))
  }

  it('a weighing sent with the old session id is refused, sent again and saved once', async () => {
    await put({})
    const at = farm()
    // The weighing is on its way when the session gets its new id.
    let refuse = () => {}
    at.register.mockImplementationOnce(
      () =>
        new Promise((done) => {
          refuse = () => done({ ok: false, reason: 'session-ended', status: 401 })
        }),
    )
    at.apis.authApi.changePassword = vi.fn(async () => {
      refuse()
      return { ok: true as const, user: gardener }
    })
    open(at, '/skift-adgangskode')
    await waitFor(() => expect(at.register).toHaveBeenCalledOnce())

    await changePassword('Nuværende adgangskode')

    await waitFor(() => expect(at.saved.size).toBe(1))
    expect(at.register).toHaveBeenCalledTimes(2)
    await pill('Forbundet. Alt er sendt.')
    expect(screen.queryByRole('alertdialog')).not.toBeInTheDocument()
  })

  it('a queue stopped by a temporary password goes on when the user has chosen their own', async () => {
    await put({})
    const at = farm()
    const temporary = { ...gardener, mustChangePassword: true }
    at.logIn(temporary)
    at.refusals.push(403, 403)
    at.apis.authApi.changePassword = vi.fn(async () => {
      at.logIn(gardener)
      return { ok: true as const, user: gardener }
    })
    open(at, '/')
    await screen.findByRole('heading', { name: 'Vælg din egen adgangskode' })
    await waitFor(() => expect(at.register).toHaveBeenCalledTimes(2))
    expect(at.saved.size).toBe(0)

    await changePassword('Midlertidig adgangskode')

    await waitFor(() => expect(at.saved.size).toBe(1))
  })

  it('no password is ever stored on the device, not when typed, sent, unanswered or changed', async () => {
    await put({ rejection: 'invalid' })
    const at = farm()
    const written: string[] = []
    vi.spyOn(IDBObjectStore.prototype, 'put').mockImplementation(function (
      this: IDBObjectStore,
      value,
      key,
    ) {
      written.push(JSON.stringify([value, key]))
      return Reflect.apply(realPut, this, key === undefined ? [value] : [value, key])
    })
    at.apis.authApi.changePassword = vi
      .fn<AuthApi['changePassword']>()
      .mockResolvedValueOnce({ ok: false, reason: 'no-answer' })
      .mockResolvedValueOnce({ ok: true, user: gardener })
    const setItem = vi.spyOn(Storage.prototype, 'setItem')
    open(at, '/skift-adgangskode')

    await changePassword('Nuværende adgangskode')
    await screen.findByText(/vi ved ikke, om adgangskoden er skiftet/)
    await userEvent.click(screen.getByRole('button', { name: 'Skift adgangskode' }))
    await screen.findByText(/^Adgangskoden er skiftet/)

    expect(written.join()).toContain(gardener.id)
    expect(written.join()).not.toMatch(/old-password|new-password/)
    expect(setItem).not.toHaveBeenCalled()
    expect(JSON.stringify(window.history.state)).not.toMatch(/old-password|new-password/)
  })
})
