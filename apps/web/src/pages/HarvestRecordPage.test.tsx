import { render, screen, waitFor, within } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { MemoryRouter } from 'react-router'
import { afterEach, describe, expect, it, vi } from 'vitest'
import App from '../App'
import type { AuthApi, CurrentUser, Role } from '../auth/authApi'
import type { OrganisationApi } from '../organisation/organisationApi'
import type {
  HarvestRecord,
  HarvestRecordApi,
  HarvestRecordSection,
} from '../overview/harvestRecordApi'
import { madeUpRecord, madeUpWeek, madeUpYear } from '../overview/harvestRecordTestData'

/** Friday 18 December 2026 is today, so the year 2026 is shown first. Names and figures are made up. */
const TODAY = '2026-12-18'

function userWith(...roles: Role[]): CurrentUser {
  return {
    id: '00000000-0000-0000-0000-000000000001',
    name: 'Test User',
    email: 'test@example.com',
    roles,
    mustChangePassword: false,
  }
}

function fakeAuthApi(user: CurrentUser): AuthApi {
  return {
    currentUser: vi.fn(async () => user),
    logIn: vi.fn(async () => ({ ok: false as const, reason: 'wrong-credentials' as const })),
    changePassword: vi.fn(async () => ({ ok: false as const, reason: 'unavailable' as const })),
    logOut: vi.fn(async () => undefined),
  }
}

const organisationApi: OrganisationApi = {
  own: vi.fn(async () => ({
    ok: true as const,
    value: { id: 'farm', name: 'Testgården', organicCertNumber: '12345' },
  })),
  changeOrganicCertNumber: vi.fn(),
}

/** Week 10 of 2026 (2 to 8 March) for Restaurant A, and week 11 for Restaurant B. */
function recordFor(
  from: string,
  to: string,
  overrides: Partial<HarvestRecord> = {},
): HarvestRecord {
  return {
    from,
    to,
    madeOn: TODAY,
    organisationName: 'Testgården',
    organicCertNumber: '12345',
    customers: [
      { customerId: 'a', name: 'Restaurant A', netGrams: 3_650 },
      { customerId: 'b', name: 'Restaurant B', netGrams: 800 },
      { customerId: 'shop', name: 'Gårdbutik', netGrams: 0 },
    ],
    netGrams: 4_450,
    sections: [
      {
        weekYear: 2026,
        week: 10,
        monday: '2026-03-02',
        customerId: 'a',
        customerName: 'Restaurant A',
        netGrams: 3_650,
        categories: [
          {
            name: 'Kål',
            netGrams: 3_500,
            crops: [
              {
                cropId: 'kale',
                name: 'Grønkål',
                variety: 'grøn',
                netGrams: 3_500,
                days: [
                  { day: '2026-03-02', netGrams: 2_500 },
                  { day: '2026-03-04', netGrams: 1_000 },
                ],
              },
            ],
          },
          {
            name: 'Salater',
            netGrams: 150,
            crops: [
              {
                cropId: 'rocket',
                name: 'Rucola',
                netGrams: 150,
                days: [{ day: '2026-03-03', netGrams: 150 }],
              },
            ],
          },
        ],
      },
      {
        weekYear: 2026,
        week: 11,
        monday: '2026-03-09',
        customerId: 'b',
        customerName: 'Restaurant B',
        netGrams: 800,
        categories: [
          {
            name: 'Kål',
            netGrams: 800,
            crops: [
              {
                cropId: 'kale',
                name: 'Grønkål',
                variety: 'grøn',
                netGrams: 800,
                days: [{ day: '2026-03-10', netGrams: 800 }],
              },
            ],
          },
        ],
      },
    ],
    ...overrides,
  }
}

function fakeApi(overrides: Partial<HarvestRecord> = {}): HarvestRecordApi {
  return {
    record: vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: recordFor(from, to, overrides),
    })),
  }
}

function renderRecord({
  user = userWith('ADMIN'),
  api = fakeApi(),
  path = '/overblik/hoestopgoerelse',
}: { user?: CurrentUser; api?: HarvestRecordApi; path?: string } = {}) {
  render(
    <MemoryRouter initialEntries={[path]}>
      <App
        authApi={fakeAuthApi(user)}
        organisationApi={organisationApi}
        harvestRecordApi={api}
        overviewToday={TODAY}
      />
    </MemoryRouter>,
  )
  return { api }
}

/** The table's rows as text, top to bottom, the total last. */
function rowTexts(table: HTMLElement) {
  return within(table)
    .getAllByRole('row')
    .map((row) => [...row.querySelectorAll('th, td')].map((cell) => cell.textContent).join(' | '))
}

afterEach(() => {
  vi.restoreAllMocks()
})

describe('Høstopgørelse (US-OV-05)', () => {
  it('AC1: asks for the year so far and shows the head with farm, number, period and day made', async () => {
    const { api } = renderRecord()

    const doc = await screen.findByRole('region', { name: 'Høstopgørelse' })
    expect(await within(doc).findByRole('heading', { name: 'Høstopgørelse' })).toBeInTheDocument()
    expect(api.record).toHaveBeenCalledWith('2026-01-01', '2026-12-31')
    expect(within(doc).getByText('1. jan. – 31. dec. 2026, nettovægt')).toBeInTheDocument()
    expect(within(doc).getByText('Lavet 18. dec. 2026')).toBeInTheDocument()
    expect(within(doc).getAllByText('Testgården')[0]).toBeInTheDocument()
    expect(within(doc).getByText('Økologinummer 12345')).toBeInTheDocument()
  })

  it('AC1: shows one table per week and customer with the crops by category and grams per day', async () => {
    renderRecord()

    const week10 = await screen.findByRole('region', { name: 'Restaurant A, uge 10' })
    const table = within(week10).getByRole('table')
    expect(rowTexts(table)).toEqual([
      'Afgrøde | Man. 2. | Tir. 3. | Ons. 4. | Tor. 5. | Fre. 6. | Lør. 7. | I alt',
      'Kål',
      'Grønkål, grøn | 2.500 g | – | 1.000 g | – | – | – | 3.500 g',
      'Salater',
      'Rucola | – | 150 g | – | – | – | – | 150 g',
      'I alt | 2.500 g | 150 g | 1.000 g | – | – | – | 3.650 g',
    ])
    expect(screen.getByRole('region', { name: 'Restaurant B, uge 11' })).toBeInTheDocument()
  })

  it('AC1: shows Sunday only when something was weighed on a Sunday', async () => {
    const sunday = recordFor('2026-01-01', '2026-12-31').sections[0]
    sunday.categories[0].crops[0].days.push({ day: '2026-03-08', netGrams: 100 })
    renderRecord({ api: fakeApi({ sections: [sunday] }) })

    const week10 = await screen.findByRole('region', { name: 'Restaurant A, uge 10' })
    expect(within(week10).getByRole('columnheader', { name: 'Søn. 8.' })).toBeInTheDocument()
  })

  it('AC3: the summary has each customer in grams and kg and the total', async () => {
    renderRecord()

    const summary = await screen.findByRole('region', { name: 'I alt for perioden' })
    expect(rowTexts(within(summary).getByRole('table'))).toEqual([
      'Kunde | Nettovægt | Kg',
      'Restaurant A | 3.650 g | 3,7 kg',
      'Restaurant B | 800 g | 0,8 kg',
      'Gårdbutik | 0 g | 0,0 kg',
      'I alt | 4.450 g | 4,5 kg',
    ])
  })

  it('says so when nothing was weighed in the period', async () => {
    renderRecord({ api: fakeApi({ sections: [], customers: [], netGrams: 0 }) })

    expect(await screen.findByText('Ingen vejninger i perioden')).toBeInTheDocument()
  })

  it('asks for the organic certification number when the farm has none', async () => {
    renderRecord({ api: fakeApi({ organicCertNumber: undefined }) })

    expect(
      await screen.findByText(
        'Økologinummeret mangler. Skriv det under Indstillinger, Organisation.',
      ),
    ).toBeInTheDocument()
  })

  it('asks for the chosen month when «Måned» is chosen', async () => {
    const { api } = renderRecord()
    await screen.findByRole('region', { name: 'Restaurant A, uge 10' })

    await userEvent.click(screen.getByRole('button', { name: 'Måned' }))

    await waitFor(() => expect(api.record).toHaveBeenCalledWith('2026-12-01', '2026-12-31'))
  })

  it('AC2: «Udskriv» opens the browser’s print dialog', async () => {
    const print = vi.spyOn(window, 'print').mockImplementation(() => undefined)
    renderRecord()
    await screen.findByRole('region', { name: 'Restaurant A, uge 10' })

    await userEvent.click(screen.getByRole('button', { name: 'Udskriv' }))

    expect(print).toHaveBeenCalledTimes(1)
  })

  it('names the PDF after the period, and the title is «Høst» again when the page is left', async () => {
    renderRecord()
    await screen.findByRole('region', { name: 'Restaurant A, uge 10' })
    expect(document.title).toBe('Høstopgørelse 2026')

    await userEvent.click(screen.getByRole('button', { name: 'Måned' }))
    await waitFor(() => expect(document.title).toBe('Høstopgørelse 2026-12'))

    const tabs = screen.getByRole('navigation', { name: 'Overblik' })
    await userEvent.click(within(tabs).getByRole('link', { name: 'Overblik' }))
    await waitFor(() => expect(document.title).toBe('Høst'))
  })

  it('is the tab «Høstopgørelse» next to «Månedsopgørelse»', async () => {
    renderRecord({ path: '/overblik' })

    const tabs = await screen.findByRole('navigation', { name: 'Overblik' })
    await userEvent.click(within(tabs).getByRole('link', { name: 'Høstopgørelse' }))

    expect(await screen.findByRole('region', { name: 'Høstopgørelse' })).toBeInTheDocument()
    expect(
      within(screen.getByRole('navigation', { name: 'Overblik' })).getByRole('link', {
        name: 'Høstopgørelse',
      }),
    ).toHaveAttribute('aria-current', 'page')
  })

  it.each<[string, Role]>([
    ['a gardener without ADMIN', 'GARDENER'],
    ['a kitchen', 'KITCHEN'],
  ])('AC4: %s does not get the page and never asks for the record', async (_, role) => {
    const { api } = renderRecord({ user: userWith(role) })

    await screen.findByRole('heading', { level: 1 })
    expect(screen.queryByRole('region', { name: 'Høstopgørelse' })).not.toBeInTheDocument()
    expect(api.record).not.toHaveBeenCalled()
  })
})

const LONG_WEEK = 'Restaurant A, uge 10'
const longWeek = () => madeUpWeek({ crops: [20, 8, 15, 3, 12, 8] })

/** The table's rows as text, also when it is hidden on the screen. */
const rowsOf = (table: Element) =>
  [...table.querySelectorAll('tr')].map((row) =>
    [...row.cells].map((cell) => cell.textContent).join(' | '),
  )

/**
 * What the print rules in index.css put on paper, week by week: the pages of a long week, or the
 * table on the screen for a short one.
 */
function paperPages(section: HarvestRecordSection): Element[] {
  const name = `${section.customerName}, uge ${section.week}`
  // The print rules leave out a section with a printout right after it.
  const next = screenSection(name).nextElementSibling
  return next?.matches('.app-record-printout') ? [...next.children] : [screenSection(name)]
}

function screenSection(name: string): Element {
  const found = document.querySelectorAll(`section[aria-label='${name}']`)
  expect(found).toHaveLength(1)
  return found[0]
}

/** Checks that a week has the same rows and total on paper as on the screen, once and in order. */
function expectPaperAsScreen(section: HarvestRecordSection) {
  const [head, ...rows] = rowsOf(
    screenSection(`${section.customerName}, uge ${section.week}`).querySelector('table')!,
  )
  const pages = paperPages(section).map((page) => rowsOf(page.querySelector('table')!))
  expect(pages.map((page) => page[0])).toEqual(pages.map(() => head))
  expect(pages.flatMap((page) => page.slice(1))).toEqual(rows)
  const crops = section.categories.flatMap((category) => category.crops)
  expect(rows).toHaveLength(crops.length + section.categories.length + 1)
}

describe('a week that is too long for one page (US-OV-05 AC2, #177)', () => {
  const renderSections = async (sections: HarvestRecordSection[]) => {
    renderRecord({ api: { record: async () => ({ ok: true, value: madeUpRecord(sections) }) } })
    await screen.findByText('I alt for perioden')
    // A year takes a while to render here.
    await waitFor(() => expect(screen.getByText('Udskriv').closest('button')).toBeEnabled(), {
      timeout: 20_000,
    })
  }

  it('has farm, number, customer, week, dates and the days on every page', async () => {
    await renderSections([longWeek()])

    const pages = paperPages(longWeek())
    expect(pages).toHaveLength(3)
    pages.forEach((page, index) => {
      expect(page).toHaveTextContent('Testgården, Økologinummer 12345')
      expect(page).toHaveTextContent(`Side ${index + 1}`)
      expect(page.querySelector('h3')).toHaveTextContent('Restaurant A, uge 10 2–8. mar. 2026')
      expect(rowsOf(page)[0]).toBe(
        'Afgrøde | Man. 2. | Tir. 3. | Ons. 4. | Tor. 5. | Fre. 6. | Lør. 7. | I alt',
      )
    })
  })

  it('has the total on the last page only, and says on the others that the week goes on', async () => {
    await renderSections([longWeek()])

    const pages = paperPages(longWeek())
    expect(pages.map((page) => page.querySelectorAll('tfoot').length)).toEqual([0, 0, 1])
    expect(pages.map((page) => /Fortsætter på næste side$/.test(page.textContent))).toEqual([
      true,
      true,
      false,
    ])
  })

  it('shows the week as one table on the screen, without the pages', async () => {
    await renderSections([longWeek()])

    expect(screen.getAllByRole('region', { name: LONG_WEEK })).toHaveLength(1)
    expect(screen.getAllByRole('table')).toHaveLength(2) // The period's summary and the week.
    expect(screen.getByTestId(`printout ${LONG_WEEK}`)).not.toBeVisible()
  })

  it('has no pages, page number or «Fortsætter» for a short week', async () => {
    await renderSections([madeUpWeek({ crops: [3, 2] })])

    expect(screen.queryByTestId(`printout ${LONG_WEEK}`)).not.toBeInTheDocument()
    expect(screen.queryByText('Side 1')).not.toBeInTheDocument()
    expect(screen.queryByText('Fortsætter på næste side')).not.toBeInTheDocument()
  })

  it('has every row and total on paper as on the screen, for a week with a Sunday and long names', async () => {
    const section = madeUpWeek({ crops: [30, 36], withSunday: true, longNames: true })
    await renderSections([section])

    expect(paperPages(section).length).toBeGreaterThan(2)
    expectPaperAsScreen(section)
  })

  it('has every row and total on paper as on the screen, for a whole year', async () => {
    const year = madeUpYear()
    await renderSections(year)

    expect(year).toHaveLength(102)
    const split = year.filter((section) => paperPages(section).length > 1)
    expect(split.length).toBeGreaterThan(20)
    expect(split.length).toBeLessThan(year.length)
    expect(document.querySelectorAll('.app-record-printout')).toHaveLength(split.length)
    year.forEach(expectPaperAsScreen)
  }, 30_000)

  /** Renders the page with a record that has not come yet, and gives what answers with it. */
  async function renderWaiting() {
    let answer: (record: HarvestRecord) => void = () => undefined
    const waiting = new Promise<HarvestRecord>((resolve) => (answer = resolve))
    renderRecord({ api: { record: async () => ({ ok: true, value: await waiting }) } })
    expect(await screen.findByRole('button', { name: 'Udskriv' })).toBeDisabled()
    return answer
  }

  /** Calls `look` for every state the page is in, because the browser can print any of them. */
  function watch(look: () => void) {
    const observer = new MutationObserver(look)
    observer.observe(document.body, { childList: true, subtree: true, attributes: true })
    return observer
  }

  const isShown = () => document.querySelector(`section[aria-label='${LONG_WEEK}']`) !== null
  const printouts = () => document.querySelectorAll('.app-record-printout').length

  it('shows the week before its pages are made, and «Udskriv» waits for them', async () => {
    const answer = await renderWaiting()
    const states = new Set<string>()
    const observer = watch(() => {
      if (!isShown()) return
      const button = screen.getByText<HTMLButtonElement>('Udskriv').closest('button')!
      states.add(`${printouts()} printouts, ${button.disabled ? 'disabled' : 'enabled'}`)
    })

    answer(madeUpRecord([longWeek()]))

    await waitFor(() => expect(screen.getByRole('button', { name: 'Udskriv' })).toBeEnabled())
    observer.disconnect()
    expect([...states]).toEqual(['0 printouts, disabled', '1 printouts, enabled'])
  })

  it('makes the pages at once when the browser prints before they are ready', async () => {
    const answer = await renderWaiting()
    const printed: number[][] = []
    const observer = watch(() => {
      if (!isShown() || printed.length > 0) return
      const before = printouts()
      window.dispatchEvent(new Event('beforeprint')) // Cmd+P in the first moment the week is there.
      printed.push([before, printouts()])
      expectPaperAsScreen(longWeek())
    })

    answer(madeUpRecord([longWeek()]))

    await waitFor(() => expect(printed).toEqual([[0, 1]]))
    observer.disconnect()
  })

  it('never has the pages of the period before', async () => {
    const other = madeUpWeek({ customer: 'Restaurant B', crops: [40] })
    const record = vi.fn(async (from: string, to: string) => ({
      ok: true as const,
      value: { ...madeUpRecord([from === '2026-01-01' ? longWeek() : other]), from, to },
    }))
    renderRecord({ api: { record } })
    await screen.findByTestId(`printout ${LONG_WEEK}`)

    await userEvent.click(screen.getByRole('button', { name: 'Måned' }))

    expect(await screen.findByTestId('printout Restaurant B, uge 10')).toBeInTheDocument()
    expect(printouts()).toBe(1)
  })
})
