import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddMenu } from './AddMenu'

function renderMenu() {
  const onCategory = vi.fn()
  const onFamily = vi.fn()
  render(
    <AddMenu
      label="Ny"
      items={[
        { label: 'Ny kategori', onSelect: onCategory },
        { label: 'Ny plantefamilie', onSelect: onFamily },
      ]}
    />,
  )
  return { onCategory, onFamily }
}

/** Makes the component believe it runs on a phone (below 900px). */
function onPhone() {
  vi.stubGlobal(
    'matchMedia',
    vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
  )
}

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AddMenu', () => {
  it('opens a menu with the ways to add, and closes when one is chosen', () => {
    const { onFamily } = renderMenu()
    const button = screen.getByRole('button', { name: 'Ny' })
    expect(button).toHaveAttribute('aria-expanded', 'false')

    fireEvent.click(button)
    expect(button).toHaveAttribute('aria-expanded', 'true')
    expect(screen.getByRole('menuitem', { name: 'Ny kategori' })).toHaveFocus()
    // The items are text only (PageHeader in the design system).
    expect(screen.getByRole('menu').querySelector('svg')).toBeNull()
    fireEvent.click(screen.getByRole('menuitem', { name: 'Ny plantefamilie' }))

    expect(onFamily).toHaveBeenCalled()
    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
  })

  it('moves with the arrow keys and closes with Esc, back on the button', () => {
    renderMenu()
    fireEvent.click(screen.getByRole('button', { name: 'Ny' }))
    const menu = screen.getByRole('menu')

    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Ny plantefamilie' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'ArrowDown' })
    expect(screen.getByRole('menuitem', { name: 'Ny kategori' })).toHaveFocus()
    fireEvent.keyDown(menu, { key: 'Escape' })

    expect(screen.queryByRole('menu')).not.toBeInTheDocument()
    expect(screen.getByRole('button', { name: 'Ny' })).toHaveFocus()
  })

  it('is a plus icon button with the label as its name on a phone', () => {
    onPhone()
    renderMenu()

    const button = screen.getByRole('button', { name: 'Ny' })
    expect(button).toHaveClass('hv-icon-btn', 'hv-icon-btn-quiet')
    expect(button).toHaveAttribute('aria-haspopup', 'menu')
    expect(button).not.toHaveTextContent('Ny')
  })
})
