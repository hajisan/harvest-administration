import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import { failureText } from '../prices/failureText'
import type { CropPrice, CropPriceInput, PricesApi, PricesResult } from '../prices/pricesApi'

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

function renderPrices(user: CurrentUser, api: PricesApi, crops: Crop[] = [spinach, kale]) {
  render(
    <MemoryRouter initialEntries={['/priser']}>
      <App
        authApi={fakeAuthApi(user)}
        cropsApi={fakeCropsApi(crops)}
        pricesApi={api}
        pricesToday="2026-06-01"
      />
    </MemoryRouter>,
  )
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
