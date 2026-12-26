import { fireEvent, render, screen } from '@testing-library/react'
import { afterEach, describe, expect, it, vi } from 'vitest'
import { AddButton } from './AddButton'

afterEach(() => {
  vi.unstubAllGlobals()
})

describe('AddButton', () => {
  it('says what it adds on an iPad', () => {
    const onClick = vi.fn()
    render(<AddButton label="Ny sæson" onClick={onClick} />)

    fireEvent.click(screen.getByRole('button', { name: 'Ny sæson' }))

    expect(screen.getByRole('button')).toHaveTextContent('Ny sæson')
    expect(onClick).toHaveBeenCalled()
  })

  it('is a plus icon button with the same name on a phone, so the title keeps its room', () => {
    vi.stubGlobal(
      'matchMedia',
      vi.fn(() => ({ matches: true, addEventListener: vi.fn(), removeEventListener: vi.fn() })),
    )
    render(<AddButton label="Ny sæson" onClick={vi.fn()} />)

    const button = screen.getByRole('button', { name: 'Ny sæson' })
    expect(button).toHaveClass('hv-icon-btn', 'hv-icon-btn-quiet')
    expect(button).toHaveTextContent('')
  })
})
