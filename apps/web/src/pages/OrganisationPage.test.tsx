import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type { DeliveryFeeRate, DeliveryFeesApi } from '../deliveryfees/deliveryFeesApi'
import type {
  Organisation,
  OrganisationApi,
  OrganisationResult,
} from '../organisation/organisationApi'

/** Thursday 17 December 2026. */
const TODAY = '2026-12-17'

/** Fictional farm and number (AC2). */
const FICTIONAL_NUMBER = 'DK-ØKO-000'

const me: CurrentUser = {
  id: '00000000-0000-0000-0000-000000000001',
  name: 'Test Admin',
  email: 'admin@example.com',
  roles: ['ADMIN'],
  mustChangePassword: false,
}

function ok<T>(value: T): OrganisationResult<T> {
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

/** Keeps the number like the API: trimmed, and removed when blank. */
function fakeOrganisationApi(start: Organisation, overrides: Partial<OrganisationApi> = {}) {
  let organisation = start
  const api: OrganisationApi = {
    own: vi.fn(async () => ok(organisation)),
    changeOrganicCertNumber: vi.fn(async (number: string) => {
      const trimmed = number.trim()
      organisation = { name: organisation.name, ...(trimmed && { organicCertNumber: trimmed }) }
      return ok(organisation)
    }),
    ...overrides,
  }
  return api
}

/** Keeps the amounts like the API: one per date, in date order. */
function fakeDeliveryFeesApi(start: DeliveryFeeRate[] = []) {
  let rates = start
  const api: DeliveryFeesApi = {
    rates: vi.fn(async () => ({ ok: true as const, value: rates })),
    setRate: vi.fn(async (validFrom: string, amount: number) => {
      rates = [...rates.filter((rate) => rate.validFrom !== validFrom), { validFrom, amount }].sort(
        (a, b) => a.validFrom.localeCompare(b.validFrom),
      )
      return { ok: true as const, value: rates }
    }),
    setOn: vi.fn(),
    change: vi.fn(),
  }
  return api
}

function renderPage(api: OrganisationApi, deliveryFeesApi = fakeDeliveryFeesApi()) {
  render(
    <MemoryRouter initialEntries={['/admin/organisation']}>
      <App
        authApi={fakeAuthApi()}
        organisationApi={api}
        deliveryFeesApi={deliveryFeesApi}
        organisationToday={TODAY}
      />
    </MemoryRouter>,
  )
}

async function certNumberField() {
  const form = await screen.findByRole('form', { name: 'Gårdens oplysninger' })
  return { form, input: within(form).getByLabelText('Økologinummer') }
}

describe('organisation settings (US-MD-05)', () => {
  it('AC1: an admin enters the certification number and it is shown as on the documents', async () => {
    const api = fakeOrganisationApi({ name: 'Example Farm' })
    renderPage(api)

    const { form, input } = await certNumberField()
    expect(within(form).getByRole('heading', { name: 'Example Farm' })).toBeInTheDocument()
    expect(input).toHaveValue('')
    fireEvent.change(input, { target: { value: FICTIONAL_NUMBER } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem økologinummer' }))

    // The delivery fee is read on its own, and its «Henter …» is a status too.
    expect(await screen.findByText('Økologinummeret er gemt')).toBeInTheDocument()
    expect(api.changeOrganicCertNumber).toHaveBeenCalledWith(FICTIONAL_NUMBER)
    expect(within(form).getByText(`Økologinummer ${FICTIONAL_NUMBER}`)).toBeInTheDocument()
  })

  it('AC1: the stored number is filled in when the page opens', async () => {
    renderPage(fakeOrganisationApi({ name: 'Example Farm', organicCertNumber: FICTIONAL_NUMBER }))

    const { input } = await certNumberField()
    expect(input).toHaveValue(FICTIONAL_NUMBER)
  })

  it('AC1: an admin removes the number by emptying the field', async () => {
    const api = fakeOrganisationApi({ name: 'Example Farm', organicCertNumber: FICTIONAL_NUMBER })
    renderPage(api)

    const { form, input } = await certNumberField()
    fireEvent.change(input, { target: { value: '' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem økologinummer' }))

    // The delivery fee is read on its own, and its «Henter …» is a status too.
    expect(await screen.findByText('Økologinummeret er fjernet')).toBeInTheDocument()
    expect(within(form).queryByText(/^Økologinummer .+/)).not.toBeInTheDocument()
  })

  it('a rejected number shows why and keeps what was typed', async () => {
    const api = fakeOrganisationApi(
      { name: 'Example Farm' },
      {
        changeOrganicCertNumber: vi.fn(async () => ({
          ok: false as const,
          reason: 'invalid' as const,
        })),
      },
    )
    renderPage(api)

    const { form, input } = await certNumberField()
    fireEvent.change(input, { target: { value: FICTIONAL_NUMBER } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem økologinummer' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('kan højst være 50 tegn')
    expect(input).toHaveValue(FICTIONAL_NUMBER)
    expect(input).toHaveAttribute('aria-invalid', 'true')
  })

  it('a page that cannot load says so', async () => {
    renderPage(
      fakeOrganisationApi(
        { name: 'Example Farm' },
        { own: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })) },
      ),
    )

    expect(await screen.findByRole('alert')).toHaveTextContent('ingen forbindelse')
  })
})

describe('delivery fee amount (US-PR-07 AC1)', () => {
  async function feeForm() {
    return screen.findByRole('form', { name: 'Leveringsgebyr' })
  }

  it('says when no amount is set yet', async () => {
    renderPage(fakeOrganisationApi({ name: 'Example Farm' }))

    expect(
      await within(await feeForm()).findByText(/Der er ikke sat et leveringsgebyr/),
    ).toBeInTheDocument()
  })

  it('AC1: an admin sets the amount from a date, and every amount is listed with its date', async () => {
    const fees = fakeDeliveryFeesApi([{ validFrom: '2026-01-01', amount: 80 }])
    renderPage(fakeOrganisationApi({ name: 'Example Farm' }), fees)

    const form = await feeForm()
    await within(form).findByText('Fra 1. jan.: 80,00 kr. pr. levering')
    fireEvent.change(within(form).getByLabelText('Beløb'), { target: { value: '92,50' } })
    fireEvent.change(within(form).getByLabelText('Gælder fra'), {
      target: { value: '2027-02-01' },
    })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem leveringsgebyr' }))

    expect(fees.setRate).toHaveBeenCalledWith('2027-02-01', 92.5)
    expect(await screen.findByRole('status')).toHaveTextContent(
      'Leveringsgebyret er gemt: 92,50 kr. pr. levering fra 1. feb. 2027',
    )
    expect(within(form).getByText('Fra 1. feb. 2027: 92,50 kr. pr. levering')).toBeInTheDocument()
    expect(within(form).getByLabelText('Gælder fra')).toHaveAttribute('type', 'date')
  })

  it('an amount that is not a number of kroner is not sent', async () => {
    const fees = fakeDeliveryFeesApi()
    renderPage(fakeOrganisationApi({ name: 'Example Farm' }), fees)

    const form = await feeForm()
    fireEvent.change(await within(form).findByLabelText('Beløb'), { target: { value: '-5' } })
    fireEvent.click(within(form).getByRole('button', { name: 'Gem leveringsgebyr' }))

    expect(await within(form).findByRole('alert')).toHaveTextContent('Skriv beløbet pr. levering')
    expect(fees.setRate).not.toHaveBeenCalled()
  })
})
