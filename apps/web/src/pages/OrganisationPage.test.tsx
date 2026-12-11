import { fireEvent, render, screen, within } from '@testing-library/react'
import { MemoryRouter } from 'react-router'
import { describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser } from '../auth/authApi'
import type {
  Organisation,
  OrganisationApi,
  OrganisationResult,
} from '../organisation/organisationApi'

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

function renderPage(api: OrganisationApi) {
  render(
    <MemoryRouter initialEntries={['/admin/organisation']}>
      <App authApi={fakeAuthApi()} organisationApi={api} />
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

    expect(await screen.findByRole('status')).toHaveTextContent('Økologinummeret er gemt')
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

    expect(await screen.findByRole('status')).toHaveTextContent('Økologinummeret er fjernet')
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
