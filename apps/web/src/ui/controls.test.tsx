import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { Checkbox } from './Checkbox'
import { DayContext, PageHeader } from './PageHeader'
import { fitTitle, FULL_TITLE } from './titleFit'
import { SelectButton } from './SelectButton'
import { Switch } from './Switch'

describe('Checkbox', () => {
  it('is a checkbox whose whole row can be tapped', () => {
    const onChange = vi.fn()
    render(
      <Checkbox checked={false} onChange={onChange}>
        Gartner
      </Checkbox>,
    )

    const box = screen.getByRole('checkbox', { name: 'Gartner' })
    expect(box).not.toBeChecked()
    fireEvent.click(box)
    expect(onChange).toHaveBeenCalledWith(true)
  })

  it('can be shown as chosen but locked', () => {
    render(
      <Checkbox checked disabled onChange={vi.fn()}>
        Administrator
      </Checkbox>,
    )

    expect(screen.getByRole('checkbox', { name: 'Administrator' })).toBeChecked()
    expect(screen.getByRole('checkbox', { name: 'Administrator' })).toBeDisabled()
  })
})

describe('Switch', () => {
  it('is a switch that says what is true when it is on', () => {
    const onChange = vi.fn()
    render(
      <Switch checked onChange={onChange}>
        Faktureres hver måned
      </Switch>,
    )

    const toggle = screen.getByRole('switch', { name: 'Faktureres hver måned' })
    expect(toggle).toBeChecked()
    fireEvent.click(toggle)
    expect(onChange).toHaveBeenCalledWith(false)
  })
})

describe('SelectButton', () => {
  function Category() {
    const [value, setValue] = useState('')
    return (
      <SelectButton
        label="Kategori"
        value={value}
        options={[
          { value: '', label: 'Vælg kategori' },
          { value: 'roots', label: 'Rodfrugter' },
        ]}
        onChange={setValue}
      />
    )
  }

  it('shows the chosen value on the button and keeps the native select for the phone', async () => {
    const { container } = render(<Category />)
    const select = screen.getByLabelText('Kategori')
    expect(select.tagName).toBe('SELECT')
    expect(container.querySelector('.hv-menu-btn')).toHaveTextContent('Vælg kategori')

    await userEvent.selectOptions(select, 'roots')

    expect(select).toHaveValue('roots')
    expect(container.querySelector('.hv-menu-btn')).toHaveTextContent('Rodfrugter')
  })

  it('as a filter, has no visible label and shows the short text of the chosen value', () => {
    const { container } = render(
      <SelectButton
        label="Kategori"
        labelHidden
        value=""
        options={[{ value: '', label: 'Alle kategorier', short: 'Alle' }]}
        onChange={vi.fn()}
      />,
    )

    expect(container.querySelector('label')).toBeNull()
    expect(screen.getByRole('combobox', { name: 'Kategori' })).toHaveValue('')
    expect(container.querySelector('.hv-menu-btn')).toHaveTextContent('Alle')
    expect(screen.getByRole('option')).toHaveTextContent('Alle kategorier')
  })

  it('tells what to choose under the field', () => {
    render(
      <SelectButton
        label="Kategori"
        value=""
        options={[{ value: '', label: 'Vælg kategori' }]}
        error="Vælg en kategori."
        onChange={vi.fn()}
      />,
    )

    expect(screen.getByRole('alert')).toHaveTextContent('Vælg en kategori.')
    expect(screen.getByLabelText('Kategori')).toHaveAttribute('aria-invalid', 'true')
  })
})

describe('PageHeader', () => {
  it('has the stalks, the title, the context and at most the actions given', () => {
    const { container } = render(
      <PageHeader
        title="Priser"
        context={<span>Uge 50</span>}
        actions={<button>Ny pris</button>}
      />,
    )

    expect(screen.getByRole('heading', { level: 1, name: 'Priser' })).toBeInTheDocument()
    expect(screen.getByText('Uge 50')).toBeInTheDocument()
    expect(container.querySelector('.hv-stalks')).toHaveAttribute('aria-hidden', 'true')
    expect(screen.queryByRole('banner')).not.toBeInTheDocument()
  })

  it('is an h2 on the settings pages, where the menu holds the h1', () => {
    render(<PageHeader level={2} title="Kunder" />)

    expect(screen.getByRole('heading', { level: 2, name: 'Kunder' })).toBeInTheDocument()
  })

  it('has the controls in the title part on an iPad', () => {
    const { container } = render(<PageHeader title="Sæsoner" controls={<button>2026</button>} />)

    expect(container.querySelector('.hv-pagehead-title')).toContainElement(
      screen.getByRole('button', { name: '2026' }),
    )
    expect(container.querySelector('.hv-pagehead-row')).toBeNull()
  })
})

describe('PageHeader on a phone', () => {
  afterEach(() => {
    vi.unstubAllGlobals()
  })

  it('has an empty context line when the page has no context, so its height is the same', () => {
    onPhone()
    const { container } = render(<PageHeader title="Organisation" />)

    expect(container.querySelector('.hv-pagehead')).toHaveClass('hv-pagehead-phone')
    const context = container.querySelector('.hv-pagehead-title > .hv-pagehead-context')
    expect(context).toBeEmptyDOMElement()
  })

  it('has the day and the week tag on the one context line', () => {
    onPhone()
    const { container } = render(
      <PageHeader title="Dagens høst" context={<DayContext day="Tir. 8. dec." week="Uge 50" />} />,
    )

    const lines = container.querySelectorAll('.hv-pagehead-title > *')
    expect(lines).toHaveLength(2)
    expect(lines[1]).toHaveTextContent('Tir. 8. dec.Uge 50')
  })

  it('has the controls in the row under the header and the actions in it', () => {
    onPhone()
    const { container } = render(
      <PageHeader
        title="Sæsoner"
        controls={<button>2026</button>}
        actions={<button aria-label="Ny sæson" />}
      />,
    )

    expect(container.querySelector('.hv-pagehead-row')).toContainElement(
      screen.getByRole('button', { name: '2026' }),
    )
    expect(container.querySelector('.hv-pagehead-actions')).toContainElement(
      screen.getByRole('button', { name: 'Ny sæson' }),
    )
  })
})

describe('fitTitle', () => {
  const room = { room: 200, contextWidth: 150, headerWidth: 360, hasActions: true }

  it('keeps 26 px when the title fits', () => {
    expect(fitTitle(FULL_TITLE, { ...room, textWidth: 120, size: 26 }).size).toBe(26)
  })

  it('gives the largest whole size from 26 px at which the title fits', () => {
    // 260 px at 26 px is 10 px per px of font size, so 199 px of room holds 19 px.
    expect(fitTitle(FULL_TITLE, { ...room, textWidth: 260, size: 26 })).toEqual({
      ...FULL_TITLE,
      size: 19,
    })
  })

  it('grows again when there is room, but never above 26 px', () => {
    expect(fitTitle({ ...FULL_TITLE, size: 17 }, { ...room, textWidth: 85, size: 17 }).size).toBe(
      26,
    )
  })

  it('moves the actions under the header when even 17 px is too wide', () => {
    expect(fitTitle(FULL_TITLE, { ...room, textWidth: 400, size: 26 })).toEqual({
      size: 17,
      actionsBelow: true,
      movedAtWidth: 360,
    })
  })

  it('moves the actions under the header when the context line does not fit whole', () => {
    expect(fitTitle(FULL_TITLE, { ...room, contextWidth: 230, textWidth: 120, size: 26 })).toEqual({
      size: 26,
      actionsBelow: true,
      movedAtWidth: 360,
    })
  })

  it('stays at 17 px without actions to move', () => {
    expect(fitTitle(FULL_TITLE, { ...room, hasActions: false, textWidth: 400, size: 26 })).toEqual({
      ...FULL_TITLE,
      size: 17,
    })
  })

  it('brings the actions back when the header is wider than when they moved', () => {
    const moved = { size: 17, actionsBelow: true, movedAtWidth: 360 }

    expect(fitTitle(moved, { ...room, textWidth: 150, size: 17 }).actionsBelow).toBe(true)
    expect(fitTitle(moved, { ...room, headerWidth: 700, textWidth: 150, size: 17 })).toEqual(
      FULL_TITLE,
    )
  })
})

/** Makes the components believe they run on a phone (below 900px). */
function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}
