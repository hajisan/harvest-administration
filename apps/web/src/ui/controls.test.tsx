import { fireEvent, render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { Checkbox } from './Checkbox'
import { PageHeader } from './PageHeader'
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
})
