import { render, screen, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { Crop, CropsApi } from '../crops/cropsApi'
import type { CustomerPricesApi } from '../prices/customerPricesApi'
import type { CropPrice, NewPricePeriodInput, PricesApi } from '../prices/pricesApi'
import type { WeighingsApi } from '../weighing/weighingsApi'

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

function price(cropId: string, pricePerKg: number): CropPrice {
  return {
    id: `${cropId}-20`,
    cropId,
    validFrom: '2026-05-11',
    fromYear: 2026,
    fromWeek: 20,
    pricePerKg,
  }
}

/** Wednesday 15 July 2026 is today, in week 29, so the new period starts in week 30. */
const today = '2026-07-15'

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

function fakePricesApi(
  prices: CropPrice[],
  startPeriod: PricesApi['startPeriod'] = vi.fn(async (period: NewPricePeriodInput) => ({
    ok: true as const,
    value: period.prices.map((p) => ({
      ...price(p.cropId, p.pricePerKg),
      id: `${p.cropId}-30`,
      validFrom: '2026-07-20',
      fromWeek: 30,
    })),
  })),
): PricesApi {
  return {
    list: vi.fn(async () => ({ ok: true as const, value: prices })),
    create: vi.fn(),
    startPeriod,
    changePrice: vi.fn(),
    remove: vi.fn(),
  }
}

const customerPricesApi: CustomerPricesApi = {
  list: vi.fn(async () => ({ ok: true as const, value: [] })),
  create: vi.fn(),
  changePrice: vi.fn(),
  remove: vi.fn(),
}

const weighingsApi = {
  missingPrices: vi.fn(async () => ({ ok: true as const, value: [] })),
} as unknown as WeighingsApi

function renderAt(path: string, user: CurrentUser, api: PricesApi) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App
        authApi={fakeAuthApi(user)}
        cropsApi={fakeCropsApi([spinach, kale])}
        customersApi={{
          list: vi.fn(async () => ({ ok: true as const, value: [] })),
          create: vi.fn(),
          change: vi.fn(),
          archive: vi.fn(),
          restore: vi.fn(),
        }}
        customerPricesApi={customerPricesApi}
        pricesApi={api}
        weighingsApi={weighingsApi}
        pricesToday={today}
      />
    </MemoryRouter>,
  )
}

async function changePrice(name: string, newPrice: string) {
  const crops = await screen.findByRole('region', { name: 'Afgrøder' })
  await userEvent.click(within(crops).getByRole('button', { name: new RegExp(name) }))
  const detail = await screen.findByRole('region', { name })
  const field = within(detail).getByLabelText('Pris pr. kg fra uge 30')
  await userEvent.clear(field)
  await userEvent.type(field, newPrice)
  return detail
}

describe('a new price period from the previous one (US-PR-06)', () => {
  it('opens from «Ny prisperiode» on Priser and starts on the next week', async () => {
    renderAt('/priser', userWith('ADMIN'), fakePricesApi([price('spinach', 100)]))

    await userEvent.click(await screen.findByRole('button', { name: 'Ny prisperiode' }))

    expect(await screen.findByRole('heading', { name: 'Ny prisperiode' })).toBeInTheDocument()
    expect(screen.getByLabelText('Fra uge')).toHaveValue('30')
    expect(screen.getByLabelText('År')).toHaveValue('2026')
    expect(screen.getByLabelText('Fra uge')).toHaveAttribute('inputmode', 'numeric')
  })

  it('AC1: copies every price of week 29, and nothing can be saved until a price changes', async () => {
    const api = fakePricesApi([price('spinach', 100), price('kale', 40)])
    renderAt('/priser/ny-periode', userWith('ADMIN'), api)

    const crops = await screen.findByRole('region', { name: 'Afgrøder' })
    expect(
      within(crops).getByRole('button', { name: /Spinat\s*Fortsætter, 100 kr\. pr\. kg/ }),
    ).toBeInTheDocument()
    expect(
      within(crops).getByRole('button', { name: /Grønkål\s*Fortsætter, 40 kr\. pr\. kg/ }),
    ).toBeInTheDocument()
    const save = screen.getByRole('button', { name: 'Gem 0 priser fra uge 30' })
    expect(save).toHaveAttribute('aria-disabled', 'true')
    await userEvent.click(save)
    expect(api.startPeriod).not.toHaveBeenCalled()
  })

  it('AC1: changes a single price before saving, and saves only that one', async () => {
    const api = fakePricesApi([price('spinach', 100), price('kale', 40)])
    renderAt('/priser/ny-periode', userWith('ADMIN'), api)

    const detail = await changePrice('Spinat', '120,50')

    expect(within(detail).getByLabelText('Pris pr. kg fra uge 30')).toHaveAttribute(
      'inputmode',
      'decimal',
    )
    expect(
      screen.getByRole('button', { name: /Spinat\s*Ændret fra 100 kr\. pr\. kg/ }),
    ).toBeInTheDocument()
    await userEvent.click(screen.getByRole('button', { name: 'Gem 1 pris fra uge 30' }))

    expect(api.startPeriod).toHaveBeenCalledWith({
      fromYear: 2026,
      fromWeek: 30,
      prices: [{ cropId: 'spinach', pricePerKg: 120.5 }],
    })
    expect(await screen.findByRole('status')).toHaveTextContent('1 pris er gemt fra uge 30')
    expect(await screen.findByRole('heading', { name: 'Priser' })).toBeInTheDocument()
  })

  it('AC1: an unchanged price that continues does not get a new period', async () => {
    const api = fakePricesApi([price('spinach', 100), price('kale', 40)])
    renderAt('/priser/ny-periode', userWith('ADMIN'), api)

    await changePrice('Grønkål', '40')
    await changePrice('Spinat', '90')
    await userEvent.click(screen.getByRole('button', { name: 'Gem 1 pris fra uge 30' }))

    expect(api.startPeriod).toHaveBeenCalledWith(
      expect.objectContaining({ prices: [{ cropId: 'spinach', pricePerKg: 90 }] }),
    )
  })

  it('does not save while a price cannot be read', async () => {
    const api = fakePricesApi([price('spinach', 100), price('kale', 40)])
    renderAt('/priser/ny-periode', userWith('ADMIN'), api)

    await changePrice('Grønkål', '45')
    const detail = await changePrice('Spinat', '12.345')

    expect(within(detail).getByText(/Skriv prisen pr\. kg/)).toBeInTheDocument()
    expect(screen.getByText('Ret prisen for Spinat, før du gemmer.')).toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Gem 1 pris fra uge 30' })).toHaveAttribute(
      'aria-disabled',
      'true',
    )
  })

  it('AC2: a crop that got a price from the week meanwhile shows a clear message and reloads', async () => {
    const api = fakePricesApi(
      [price('spinach', 100), price('kale', 40)],
      vi.fn(async () => ({ ok: false as const, reason: 'overlap' as const })),
    )
    renderAt('/priser/ny-periode', userWith('ADMIN'), api)

    await changePrice('Spinat', '120')
    await userEvent.click(screen.getByRole('button', { name: 'Gem 1 pris fra uge 30' }))

    expect(await screen.findByRole('alert')).toHaveTextContent(
      'En afgrøde har fået en pris fra ugen, mens du rettede.',
    )
    expect(api.list).toHaveBeenCalledTimes(2)
  })

  it('says how many crops have no price the week before', async () => {
    renderAt('/priser/ny-periode', userWith('ADMIN'), fakePricesApi([price('spinach', 100)]))

    expect(
      await screen.findByText('1 afgrøde har ingen pris i uge 29. Den kommer ikke med.'),
    ).toBeInTheDocument()
  })

  it('a gardener without ADMIN has no «Ny prisperiode» and cannot open the page', async () => {
    renderAt('/priser', userWith('GARDENER'), fakePricesApi([price('spinach', 100)]))
    expect(await screen.findByRole('heading', { name: 'Priser' })).toBeInTheDocument()
    expect(screen.queryByRole('button', { name: 'Ny prisperiode' })).not.toBeInTheDocument()
  })

  it('a gardener without ADMIN who opens the address does not see the page', async () => {
    renderAt('/priser/ny-periode', userWith('GARDENER'), fakePricesApi([price('spinach', 100)]))

    expect(await screen.findByRole('heading', { level: 1 })).not.toHaveTextContent('Ny prisperiode')
  })
})
