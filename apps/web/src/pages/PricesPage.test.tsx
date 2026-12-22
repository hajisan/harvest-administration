import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import { failureText } from '../prices/failureText'
import type { CropPrice, CropPriceInput, PricesApi, PricesResult } from '../prices/pricesApi'
import type { Customer, CustomersApi } from '../customers/customersApi'
import type {
  CustomerPrice,
  CustomerPriceInput,
  CustomerPricesApi,
} from '../prices/customerPricesApi'
import { overlapForCustomerText } from '../prices/customerPriceText'
import type { MissingPriceCrop, Weighing, WeighingsApi } from '../weighing/weighingsApi'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function crop(id: string, name: string): Crop {
  return { id, name, categoryId: 'category', containerIds: [], archived: false }
}

const spinach = crop('spinach', 'Spinat')
const kale = crop('kale', 'Grønkål')

const spinachFromWeek20: CropPrice = {
  id: 'price-20',
  cropId: spinach.id,
  validFrom: '2026-05-11',
  fromYear: 2026,
  fromWeek: 20,
  pricePerKg: 100,
}

function ok<T>(value: T): PricesResult<T> {
  return { ok: true, value }
}

function fakeAuthApi(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

function fakeCropsApi(crops: Crop[]): CropsApi {
  return {
    listCrops: vi.fn(async () => ({ ok: true as const, value: crops })),
    createCrop: vi.fn(),
    changeCrop: vi.fn(),
    archiveCrop: vi.fn(),
    restoreCrop: vi.fn(),
    listCategories: vi.fn(async () => ({
      ok: true as const,
      value: [{ id: 'category', name: 'Bladgrønt' }],
    })),
    createCategory: vi.fn(),
    renameCategory: vi.fn(),
    listPlantFamilies: vi.fn(),
    createPlantFamily: vi.fn(),
    renamePlantFamily: vi.fn(),
  }
}

/**
 * Keeps prices like the API for one week-based chain: a new price ends the one before it the
 * day before (AC2), and a second price from the same week is an overlap (AC3).
 */
function fakePricesApi(initial: CropPrice[] = [], overrides: Partial<PricesApi> = {}): PricesApi {
  let prices = [...initial]
  return {
    list: vi.fn(async () => ({ ok: true as const, value: prices })),
    create: vi.fn(async (input: CropPriceInput) => {
      const monday = input.fromWeek === 30 ? '2026-07-20' : '2026-05-11'
      if (prices.some((p) => p.cropId === input.cropId && p.fromWeek === input.fromWeek)) {
        return { ok: false as const, reason: 'overlap' as const }
      }
      prices = prices.map((p) =>
        p.cropId === input.cropId && p.validTo === undefined && p.validFrom < monday
          ? { ...p, validTo: '2026-07-19', toYear: 2026, toWeek: input.fromWeek - 1 }
          : p,
      )
      const created: CropPrice = {
        id: `price-${input.fromWeek}`,
        cropId: input.cropId,
        validFrom: monday,
        fromYear: input.fromYear,
        fromWeek: input.fromWeek,
        pricePerKg: input.pricePerKg,
      }
      prices = [...prices, created]
      return ok(created)
    }),
    startPeriod: vi.fn(),
    changePrice: vi.fn(async (id: string, pricePerKg: number) => {
      prices = prices.map((p) => (p.id === id ? { ...p, pricePerKg } : p))
      return ok(prices.find((p) => p.id === id)!)
    }),
    remove: vi.fn(async (id: string) => {
      prices = prices.filter((p) => p.id !== id)
      return ok(null)
    }),
    ...overrides,
  }
}

const customersApi: CustomersApi = {
  list: vi.fn(async () => ({
    ok: true as const,
    value: [
      {
        id: 'restaurant-a',
        name: 'Restaurant A',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'BLAABAER' as const,
      },
      {
        id: 'restaurant-b',
        name: 'Restaurant B',
        invoiced: true,
        archived: false,
        deliveryFeeApplies: false,
        tagColour: 'KOBBER' as const,
      },
    ],
  })),
  create: vi.fn(),
  change: vi.fn(),
  archive: vi.fn(),
  restore: vi.fn(),
}

/** Monday 1 June 2026 is today, in week 23. The missing prices are from week 22. */
const spinachMissing: MissingPriceCrop = {
  cropId: spinach.id,
  weighings: [
    { id: 'w-oldest', customerId: 'restaurant-b', weighedOn: '2026-05-26', netGrams: 2350 },
    { id: 'w-later', customerId: 'restaurant-a', weighedOn: '2026-05-29', netGrams: 1000 },
  ],
}
const kaleMissing: MissingPriceCrop = {
  cropId: kale.id,
  weighings: [{ id: 'w-kale', customerId: 'restaurant-a', weighedOn: '2026-05-28', netGrams: 800 }],
}

function resolved(id: string, status: Weighing['priceStatus'], pricePerKg?: number): Weighing {
  return {
    id,
    cropId: spinach.id,
    customerId: 'restaurant-b',
    weighedOn: '2026-05-26',
    containerCount: 0,
    tareGramsEach: 0,
    grossGrams: 2350,
    netGrams: 2350,
    ...(pricePerKg ? { pricePerKg } : {}),
    priceStatus: status,
    amount: 0,
    createdAt: '2026-05-26T09:00:00Z',
    registeredAt: '2026-05-26T09:00:00Z',
    cropAndCustomerFixed: false,
  }
}

/** The weighings missing a price, as an administrator sees them. */
function fakeWeighingsApi(missing: MissingPriceCrop[] = []): WeighingsApi {
  return {
    onDay: vi.fn(async () => ({ ok: true as const, value: [] })),
    register: vi.fn(),
    missingPrices: vi.fn(async () => ({ ok: true as const, value: missing })),
    setFree: vi.fn(async (id: string, free: boolean) => ({
      ok: true as const,
      value: resolved(id, free ? 'FREE' : 'MISSING'),
    })),
    useValidPrice: vi.fn(async (id: string) => ({
      ok: true as const,
      value: resolved(id, 'PRICED', 100),
    })),
    correct: vi.fn(),
    remove: vi.fn(),
    restore: vi.fn(),
    history: vi.fn(async () => ({ ok: true as const, value: [] })),
  }
}

/**
 * Keeps customer prices like the API for one chain per crop and customer: without a last week a
 * price lasts until the customer's next one, and a second price from the same week is an overlap.
 */
function fakeCustomerPricesApi(initial: CustomerPrice[] = []): CustomerPricesApi {
  let prices = [...initial]
  return {
    list: vi.fn(async () => ({ ok: true as const, value: prices })),
    create: vi.fn(async (input: CustomerPriceInput) => {
      const same = (p: CustomerPrice) =>
        p.cropId === input.cropId && p.customerId === input.customerId
      if (prices.some((p) => same(p) && p.fromWeek === input.fromWeek)) {
        return { ok: false as const, reason: 'overlap' as const }
      }
      const created: CustomerPrice = {
        id: `own-${input.customerId}-${input.fromWeek}`,
        cropId: input.cropId,
        customerId: input.customerId,
        validFrom: '2026-05-11',
        fromYear: input.fromYear,
        fromWeek: input.fromWeek,
        ...(input.toWeek
          ? { validTo: '2026-06-21', toYear: input.toYear, toWeek: input.toWeek }
          : {}),
        pricePerKg: input.pricePerKg,
      }
      prices = [...prices, created]
      return ok(created)
    }),
    changePrice: vi.fn(async (id: string, pricePerKg: number) => {
      prices = prices.map((p) => (p.id === id ? { ...p, pricePerKg } : p))
      return ok(prices.find((p) => p.id === id)!)
    }),
    remove: vi.fn(async (id: string) => {
      prices = prices.filter((p) => p.id !== id)
      return ok(null)
    }),
  }
}

function renderPrices(
  user: CurrentUser,
  api: PricesApi,
  crops: Crop[] = [spinach, kale],
  weighingsApi: WeighingsApi = fakeWeighingsApi(),
  customerPricesApi: CustomerPricesApi = fakeCustomerPricesApi(),
  customers: CustomersApi = customersApi,
) {
  render(
    <MemoryRouter initialEntries={['/priser']}>
      <App
        authApi={fakeAuthApi(user)}
        cropsApi={fakeCropsApi(crops)}
        customersApi={customers}
        customerPricesApi={customerPricesApi}
        pricesApi={api}
        weighingsApi={weighingsApi}
        pricesToday="2026-06-01"
      />
    </MemoryRouter>,
  )
}

/** Opens the list from «Sæt pris» in the banner and the price panel for the crop. */
async function openPriceFor(cropName: string) {
  await userEvent.click(await screen.findByRole('button', { name: 'Sæt pris' }))
  const list = await screen.findByRole('dialog', { name: 'Mangler pris' })
  await userEvent.click(within(list).getByRole('button', { name: new RegExp(`^${cropName},`) }))
  return screen.findByRole('dialog', { name: `Pris for ${cropName}` })
}

async function chooseCrop(name: string) {
  const crops = await screen.findByRole('region', { name: 'Afgrøder' })
  await userEvent.click(within(crops).getByRole('button', { name: new RegExp(name) }))
  return screen.findByRole('region', { name })
}

async function setPrice(detail: HTMLElement, price: string, week: string) {
  const form = within(detail).getByRole('form', { name: 'Ny pris' })
  await userEvent.type(within(form).getByLabelText('Pris pr. kg'), price)
  await userEvent.type(within(form).getByLabelText('Fra uge'), week)
  await userEvent.click(within(form).getByRole('button', { name: 'Gem pris' }))
}

describe('price list for the administrator (US-PR-01)', () => {
  it('AC1: sets 100 kr. pr. kg from week 20 for every customer', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api)
    expect(await screen.findByRole('button', { name: /Spinat\s*Ingen pris/ })).toBeInTheDocument()

    const detail = await chooseCrop('Spinat')
    await setPrice(detail, '100', '20')

    expect(api.create).toHaveBeenCalledWith({
      cropId: spinach.id,
      fromYear: 2026,
      fromWeek: 20,
      pricePerKg: 100,
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Prisen for spinat er gemt: 100 kr. pr. kg fra uge 20',
    )
    const period = within(detail).getByRole('listitem')
    expect(period).toHaveTextContent('Fra uge 20')
    expect(period).toHaveTextContent('Gælder i dag')
    expect(
      screen.getByRole('button', { name: /Spinat\s*Fra uge 20\s*100 kr\. pr\. kg/ }),
    ).toBeInTheDocument()
  })

  it('AC2: a new price from week 30 shows the first price ending in week 29', async () => {
    const api = fakePricesApi([spinachFromWeek20])
    renderPrices(userWith('ADMIN'), api)

    const detail = await chooseCrop('Spinat')
    await setPrice(detail, '80', '30')

    const periods = await within(detail).findAllByRole('listitem')
    expect(periods).toHaveLength(2)
    expect(periods[0]).toHaveTextContent('Fra uge 30')
    expect(periods[1]).toHaveTextContent('Uge 20–29')
    expect(periods[1]).toHaveTextContent('11. maj – 19. jul.')
  })

  it('AC3: a second price from the same week shows a clear message', async () => {
    renderPrices(userWith('ADMIN'), fakePricesApi([spinachFromWeek20]))

    const detail = await chooseCrop('Spinat')
    await setPrice(detail, '90', '20')

    expect(await within(detail).findByRole('alert')).toHaveTextContent(failureText.overlap)
    expect(within(detail).getAllByRole('listitem')).toHaveLength(1)
  })

  it('AC5: price fields open a decimal keyboard and week and year a numeric one', async () => {
    renderPrices(userWith('ADMIN'), fakePricesApi([spinachFromWeek20]))

    const detail = await chooseCrop('Spinat')
    const form = within(detail).getByRole('form', { name: 'Ny pris' })
    expect(within(form).getByLabelText('Pris pr. kg')).toHaveAttribute('inputmode', 'decimal')
    expect(within(form).getByLabelText('Fra uge')).toHaveAttribute('inputmode', 'numeric')
    expect(within(form).getByLabelText('År')).toHaveAttribute('inputmode', 'numeric')

    await userEvent.click(within(detail).getByRole('button', { name: 'Ret prisen fra uge 20' }))
    const edit = within(detail).getByRole('form', { name: 'Ret prisen fra uge 20' })
    expect(within(edit).getByLabelText('Pris pr. kg')).toHaveAttribute('inputmode', 'decimal')
  })

  it('reads a price with a Danish comma', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api)

    await setPrice(await chooseCrop('Spinat'), '12,50', '20')

    expect(api.create).toHaveBeenCalledWith(expect.objectContaining({ pricePerKg: 12.5 }))
  })

  it('rejects a price or week it cannot read before sending', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api)
    const detail = await chooseCrop('Spinat')

    await setPrice(detail, '12,345', '20')
    expect(await within(detail).findByRole('alert')).toHaveTextContent('højst to decimaler')

    const form = within(detail).getByRole('form', { name: 'Ny pris' })
    await userEvent.clear(within(form).getByLabelText('Pris pr. kg'))
    await userEvent.clear(within(form).getByLabelText('Fra uge'))
    await setPrice(detail, '12', '54')
    expect(await within(detail).findByRole('alert')).toHaveTextContent('fra 1 til 53')
    expect(api.create).not.toHaveBeenCalled()
  })

  it('corrects the price of a period', async () => {
    const api = fakePricesApi([spinachFromWeek20])
    renderPrices(userWith('ADMIN'), api)
    const detail = await chooseCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Ret prisen fra uge 20' }))
    const edit = within(detail).getByRole('form', { name: 'Ret prisen fra uge 20' })
    const field = within(edit).getByLabelText('Pris pr. kg')
    await userEvent.clear(field)
    await userEvent.type(field, '95,5')
    await userEvent.click(within(edit).getByRole('button', { name: 'Gem pris' }))

    expect(api.changePrice).toHaveBeenCalledWith(spinachFromWeek20.id, 95.5)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Prisen for spinat fra uge 20 er rettet til 95,50 kr. pr. kg',
    )
  })

  it('deletes a period after confirmation', async () => {
    const api = fakePricesApi([spinachFromWeek20])
    renderPrices(userWith('ADMIN'), api)
    const detail = await chooseCrop('Spinat')

    await userEvent.click(within(detail).getByRole('button', { name: 'Slet prisen fra uge 20' }))
    await userEvent.click(within(detail).getByRole('button', { name: 'Slet prisen' }))

    expect(api.remove).toHaveBeenCalledWith(spinachFromWeek20.id)
    expect(await within(detail).findByText(/Afgrøden har ingen pris endnu/)).toBeInTheDocument()
  })

  it('finds a crop by searching', async () => {
    renderPrices(userWith('ADMIN'), fakePricesApi())
    const crops = await screen.findByRole('region', { name: 'Afgrøder' })

    await userEvent.type(within(crops).getByLabelText('Søg afgrøde'), 'grøn')

    expect(within(crops).getAllByRole('button')).toHaveLength(1)
    expect(within(crops).getByRole('button', { name: /Grønkål/ })).toBeInTheDocument()
  })
})

describe('price list for the gardener (US-PR-01 AC6)', () => {
  it('AC6: a gardener without ADMIN sees the prices but cannot create, correct or delete', async () => {
    const api = fakePricesApi([spinachFromWeek20])
    renderPrices(userWith('GARDENER'), api)

    expect(
      await screen.findByText('Du kan se priserne. Kun administratorer kan ændre dem.'),
    ).toBeInTheDocument()
    const detail = await chooseCrop('Spinat')

    expect(within(detail).getByRole('listitem')).toHaveTextContent('100 kr. pr. kg')
    expect(within(detail).queryByRole('form')).not.toBeInTheDocument()
    expect(within(detail).queryByRole('button', { name: /Ret|Slet|Gem/ })).not.toBeInTheDocument()
  })

  it('AC6: a gardener reaches the price list from the navigation', async () => {
    renderPrices(userWith('GARDENER'), fakePricesApi())

    const nav = await screen.findByRole('navigation', { name: 'Skærme' })
    expect(within(nav).getByRole('link', { name: 'Priser' })).toHaveAttribute('href', '/priser')
  })
})

describe('weighings missing a price on Priser (US-VE-03)', () => {
  it('AC1: lists the weighings missing a price by crop with customer, date and net weight', async () => {
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi(),
      [spinach, kale],
      fakeWeighingsApi([spinachMissing, kaleMissing]),
    )

    expect(await screen.findByText('3 vejninger mangler pris')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Sæt pris' }))

    const list = await screen.findByRole('dialog', { name: 'Mangler pris' })
    const crops = within(list).getAllByRole('button')
    expect(crops).toHaveLength(2)
    expect(crops[0]).toHaveTextContent('Grønkål, 1 vejning')
    expect(crops[0]).toHaveTextContent('Restaurant A, tor. 28. maj, 800 g')
    expect(crops[1]).toHaveTextContent('Spinat, 2 vejninger')
    expect(crops[1]).toHaveTextContent('Restaurant B, tir. 26. maj, 2.350 g')
    expect(crops[1]).toHaveTextContent('Restaurant A, fre. 29. maj, 1.000 g')
  })

  it('AC2: sets the price in place from the week of the oldest weighing', async () => {
    const api = fakePricesApi()
    const weighingsApi = fakeWeighingsApi([spinachMissing])
    renderPrices(userWith('ADMIN'), api, [spinach, kale], weighingsApi)

    const panel = await openPriceFor('Spinat')
    expect(panel).toHaveTextContent('Restaurant B, tir. 26. maj, 2.350 g')
    expect(within(panel).getByRole('group', { name: 'Gælder fra' })).toHaveTextContent('Uge 22')
    expect(panel).toHaveTextContent('Gælder også de andre vejninger af spinat fra uge 22.')
    expect(within(panel).getByLabelText('Pris pr. kg')).toHaveAttribute('inputmode', 'decimal')

    await userEvent.type(within(panel).getByLabelText('Pris pr. kg'), '32')
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem pris' }))

    expect(api.create).toHaveBeenCalledWith({
      cropId: spinach.id,
      fromYear: 2026,
      fromWeek: 22,
      pricePerKg: 32,
    })
    expect(
      await screen.findByText('Prisen for spinat er gemt: 32 kr. pr. kg fra uge 22'),
    ).toBeInTheDocument()
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
    expect(weighingsApi.missingPrices).toHaveBeenCalledTimes(2)
    expect(screen.getByRole('heading', { name: 'Priser' })).toBeInTheDocument()
  })

  it('AC2: «Gælder fra» can be moved to another week', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api, [spinach, kale], fakeWeighingsApi([spinachMissing]))

    const panel = await openPriceFor('Spinat')
    await userEvent.click(within(panel).getByRole('button', { name: 'Tidligere uge' }))
    await userEvent.type(within(panel).getByLabelText('Pris pr. kg'), '32,50')
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem pris' }))

    expect(api.create).toHaveBeenCalledWith({
      cropId: spinach.id,
      fromYear: 2026,
      fromWeek: 21,
      pricePerKg: 32.5,
    })
  })

  it('AC2: a week where the crop already has a price says so in the panel', async () => {
    const api = fakePricesApi([], {
      create: vi.fn(async () => ({ ok: false as const, reason: 'overlap' as const })),
    })
    renderPrices(userWith('ADMIN'), api, [spinach, kale], fakeWeighingsApi([spinachMissing]))

    const panel = await openPriceFor('Spinat')
    await userEvent.type(within(panel).getByLabelText('Pris pr. kg'), '32')
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem pris' }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent(
      'Spinat har allerede en pris fra uge 22.',
    )
  })

  it('AC2: a price that cannot be read is not sent', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api, [spinach, kale], fakeWeighingsApi([spinachMissing]))

    const panel = await openPriceFor('Spinat')
    await userEvent.click(within(panel).getByRole('button', { name: 'Gem pris' }))

    expect(await within(panel).findByRole('alert')).toHaveTextContent('Skriv prisen pr. kg')
    expect(api.create).not.toHaveBeenCalled()
  })

  it("offers the price already valid on the weighing's day", async () => {
    const weighingsApi = fakeWeighingsApi([spinachMissing])
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      weighingsApi,
    )

    const panel = await openPriceFor('Spinat')
    await userEvent.click(
      await within(panel).findByRole('button', { name: 'Brug gældende pris (100 kr. pr. kg)' }),
    )

    expect(weighingsApi.useValidPrice).toHaveBeenCalledWith('w-oldest')
    expect(
      await screen.findByText('Den gældende pris er brugt for spinat: 100 kr. pr. kg'),
    ).toBeInTheDocument()
  })

  it('does not offer a valid price when the crop has none on the day', async () => {
    const api = fakePricesApi()
    renderPrices(userWith('ADMIN'), api, [spinach, kale], fakeWeighingsApi([spinachMissing]))

    const panel = await openPriceFor('Spinat')

    // The page and the panel have both read the prices.
    await waitFor(() => expect(api.list).toHaveBeenCalledTimes(2))
    expect(
      within(panel).queryByRole('button', { name: /Brug gældende pris/ }),
    ).not.toBeInTheDocument()
  })

  it('AC3: marks the weighing free, and «Fortryd» undoes it', async () => {
    const weighingsApi = fakeWeighingsApi([spinachMissing])
    renderPrices(userWith('ADMIN'), fakePricesApi(), [spinach, kale], weighingsApi)

    const panel = await openPriceFor('Spinat')
    await userEvent.click(within(panel).getByRole('button', { name: 'Markér gratis' }))

    expect(weighingsApi.setFree).toHaveBeenCalledWith('w-oldest', true)
    expect(await screen.findByText('Spinat er markeret gratis')).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Fortryd' }))
    expect(weighingsApi.setFree).toHaveBeenCalledWith('w-oldest', false)
  })

  it('shows no banner when no weighing is missing a price', async () => {
    renderPrices(userWith('ADMIN'), fakePricesApi())

    await screen.findByRole('button', { name: /Spinat/ })
    expect(screen.queryByRole('button', { name: 'Sæt pris' })).not.toBeInTheDocument()
  })

  it('AC5: a gardener without ADMIN sees no missing prices on Priser', async () => {
    const weighingsApi = fakeWeighingsApi([spinachMissing])
    renderPrices(userWith('GARDENER'), fakePricesApi(), [spinach, kale], weighingsApi)

    await screen.findByRole('button', { name: /Spinat/ })
    expect(screen.queryByRole('button', { name: 'Sæt pris' })).not.toBeInTheDocument()
    expect(weighingsApi.missingPrices).not.toHaveBeenCalled()
  })
})

const farmShop: Customer = {
  id: 'farm-shop',
  name: 'Gårdbutik',
  invoiced: false,
  archived: false,
  deliveryFeeApplies: false,
  tagColour: 'HINDBAER',
}

/** The two restaurants and the farm shop, which is not invoiced. */
function customersWithFarmShop(): CustomersApi {
  return {
    ...customersApi,
    list: vi.fn(async () => {
      const restaurants = await customersApi.list()
      return {
        ok: true as const,
        value: [...(restaurants.ok ? restaurants.value : []), farmShop],
      }
    }),
  }
}

const restaurantBFromWeek20: CustomerPrice = {
  id: 'own-b-20',
  cropId: spinach.id,
  customerId: 'restaurant-b',
  validFrom: '2026-05-11',
  fromYear: 2026,
  fromWeek: 20,
  pricePerKg: 120,
}

/** Opens «Sæt egen pris for …» for the chosen customer and saves the price. */
async function setOwnPrice(
  detail: HTMLElement,
  customerName: string,
  price: string,
  week: string,
  lastWeek = '',
) {
  const customers = within(detail).getByRole('group', { name: 'Kundepris for' })
  await userEvent.click(within(customers).getByRole('button', { name: customerName }))
  await userEvent.click(
    within(detail).getByRole('button', { name: `Sæt egen pris for ${customerName}` }),
  )
  const form = within(detail).getByRole('form', { name: `Ny pris for ${customerName}` })
  await userEvent.type(within(form).getByLabelText('Pris pr. kg'), price)
  await userEvent.type(within(form).getByLabelText('Fra uge'), week)
  if (lastWeek) await userEvent.type(within(form).getByLabelText('Til uge'), lastWeek)
  await userEvent.click(within(form).getByRole('button', { name: 'Gem pris' }))
}

describe('customer prices on Priser (US-PR-03)', () => {
  it('AC1: gives Restaurant B its own price, and Restaurant A keeps the price for every customer', async () => {
    const customerPrices = fakeCustomerPricesApi()
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      customerPrices,
    )

    const detail = await chooseCrop('Spinat')
    await setOwnPrice(detail, 'Restaurant B', '120', '20')

    expect(customerPrices.create).toHaveBeenCalledWith({
      cropId: spinach.id,
      customerId: 'restaurant-b',
      fromYear: 2026,
      fromWeek: 20,
      pricePerKg: 120,
    })
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Prisen for spinat til Restaurant B er gemt: 120 kr. pr. kg fra uge 20',
    )
    const own = await within(detail).findByRole('list', { name: 'Priser for Restaurant B' })
    expect(own).toHaveTextContent('120 kr. pr. kg')
    expect(own).toHaveTextContent('Gælder i dag')
    expect(
      screen.getByRole('button', {
        name: /Spinat\s*Fra uge 20, egen pris for Restaurant B\s*100 kr\. pr\. kg/,
      }),
    ).toBeInTheDocument()

    const customers = within(detail).getByRole('group', { name: 'Kundepris for' })
    await userEvent.click(within(customers).getByRole('button', { name: 'Restaurant A' }))
    expect(
      within(detail).getByText('Restaurant A bruger prisen for alle kunder.'),
    ).toBeInTheDocument()
  })

  it('AC1: shows first the customer that has its own price', async () => {
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      fakeCustomerPricesApi([restaurantBFromWeek20]),
    )

    const detail = await chooseCrop('Spinat')
    const customers = within(detail).getByRole('group', { name: 'Kundepris for' })
    expect(within(customers).getByRole('button', { name: 'Restaurant B' })).toHaveAttribute(
      'aria-pressed',
      'true',
    )
    expect(within(detail).getByRole('list', { name: 'Priser for Restaurant B' })).toHaveTextContent(
      'Fra uge 20',
    )
  })

  it('sends «Til uge», in the year after when it is before the first week', async () => {
    const customerPrices = fakeCustomerPricesApi()
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi(),
      [spinach, kale],
      fakeWeighingsApi(),
      customerPrices,
    )

    const detail = await chooseCrop('Spinat')
    await setOwnPrice(detail, 'Restaurant B', '120', '20', '25')
    expect(customerPrices.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromWeek: 20, toYear: 2026, toWeek: 25 }),
    )
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Prisen for spinat til Restaurant B er gemt: 120 kr. pr. kg fra uge 20 til og med uge 25',
    )

    await setOwnPrice(detail, 'Restaurant A', '110', '50', '2')
    expect(customerPrices.create).toHaveBeenLastCalledWith(
      expect.objectContaining({ fromYear: 2026, fromWeek: 50, toYear: 2027, toWeek: 2 }),
    )
  })

  it('AC2: the farm shop, which is not invoiced, can get its own price', async () => {
    const customerPrices = fakeCustomerPricesApi()
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      customerPrices,
      customersWithFarmShop(),
    )

    const detail = await chooseCrop('Spinat')
    await setOwnPrice(detail, 'Gårdbutik', '60', '20')

    expect(customerPrices.create).toHaveBeenCalledWith(
      expect.objectContaining({ customerId: farmShop.id, pricePerKg: 60 }),
    )
    expect(
      await within(detail).findByRole('list', { name: 'Priser for Gårdbutik' }),
    ).toHaveTextContent('60 kr. pr. kg')
  })

  it('AC3: a second price for the customer from the same week shows a clear message', async () => {
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      fakeCustomerPricesApi([restaurantBFromWeek20]),
    )

    const detail = await chooseCrop('Spinat')
    await setOwnPrice(detail, 'Restaurant B', '130', '20')

    expect(await within(detail).findByRole('alert')).toHaveTextContent(
      overlapForCustomerText('Restaurant B'),
    )
  })

  it('corrects and deletes a customer price', async () => {
    const customerPrices = fakeCustomerPricesApi([restaurantBFromWeek20])
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      customerPrices,
    )

    const detail = await chooseCrop('Spinat')
    await userEvent.click(
      within(detail).getByRole('button', { name: 'Ret prisen for Restaurant B fra uge 20' }),
    )
    const edit = within(detail).getByRole('form', {
      name: 'Ret prisen for Restaurant B fra uge 20',
    })
    await userEvent.clear(within(edit).getByLabelText('Pris pr. kg'))
    await userEvent.type(within(edit).getByLabelText('Pris pr. kg'), '125')
    await userEvent.click(within(edit).getByRole('button', { name: 'Gem pris' }))
    expect(customerPrices.changePrice).toHaveBeenCalledWith('own-b-20', 125)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Prisen for spinat til Restaurant B fra uge 20 er rettet til 125 kr. pr. kg',
    )

    await userEvent.click(
      within(detail).getByRole('button', { name: 'Slet prisen for Restaurant B fra uge 20' }),
    )
    await userEvent.click(within(detail).getByRole('button', { name: 'Slet prisen' }))
    expect(customerPrices.remove).toHaveBeenCalledWith('own-b-20')
    expect(
      await within(detail).findByText('Restaurant B bruger prisen for alle kunder.'),
    ).toBeInTheDocument()
  })

  it('AC4: a gardener without ADMIN sees customer prices but cannot set, correct or delete them', async () => {
    renderPrices(
      userWith('GARDENER'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi(),
      fakeCustomerPricesApi([restaurantBFromWeek20]),
    )

    const detail = await chooseCrop('Spinat')
    expect(within(detail).getByRole('list', { name: 'Priser for Restaurant B' })).toHaveTextContent(
      '120 kr. pr. kg',
    )
    expect(within(detail).queryByRole('button', { name: /Sæt egen pris/ })).not.toBeInTheDocument()
    expect(within(detail).queryByRole('button', { name: /Ret|Slet|Gem/ })).not.toBeInTheDocument()
  })

  it('offers the customer price as the valid price for a weighing missing one', async () => {
    renderPrices(
      userWith('ADMIN'),
      fakePricesApi([spinachFromWeek20]),
      [spinach, kale],
      fakeWeighingsApi([spinachMissing]),
      fakeCustomerPricesApi([restaurantBFromWeek20]),
    )

    const panel = await openPriceFor('Spinat')
    expect(panel).toHaveTextContent('Restaurant B, tir. 26. maj, 2.350 g')
    expect(
      await within(panel).findByRole('button', { name: 'Brug gældende pris (120 kr. pr. kg)' }),
    ).toBeInTheDocument()
  })
})
