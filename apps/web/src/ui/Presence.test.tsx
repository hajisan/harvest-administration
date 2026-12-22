import { act, fireEvent, render, screen } from '@testing-library/react'
import { readFileSync } from 'node:fs'
import { useState } from 'react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { EXIT_MS } from './leaving'
import { Presence } from './Presence'
import { Sheet } from './Sheet'

/** An iPad with or without «Reducer bevægelse». */
function withMotion(reduced: boolean) {
  vi.stubGlobal(
    'matchMedia',
    vi.fn((query: string) => ({
      matches: query.includes('reduced-motion') && reduced,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    })),
  )
}

function Page() {
  const [open, setOpen] = useState<string | null>(null)
  return (
    <>
      <button onClick={() => setOpen('Ny linje')}>Tilføj</button>
      <Presence>
        {open === 'Ny linje' && (
          <Sheet title="Ny linje" onClose={() => setOpen(null)}>
            <input aria-label="Tekst" />
            <button onClick={() => setOpen('Slet linje?')}>Slet linje</button>
          </Sheet>
        )}
      </Presence>
      <Presence>
        {open === 'Slet linje?' && (
          <Sheet title="Slet linje?" onClose={() => setOpen(null)}>
            Den kommer ikke med på opgørelsen.
          </Sheet>
        )}
      </Presence>
    </>
  )
}

function open() {
  const button = screen.getByRole('button', { name: 'Tilføj' })
  button.focus()
  fireEvent.click(button)
  return screen.getByRole('dialog', { name: 'Ny linje' })
}

const close = () => fireEvent.click(screen.getByRole('button', { name: 'Luk' }))

describe('Presence (#162)', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
    vi.unstubAllGlobals()
  })

  it('keeps a closed sheet while it moves out, where it cannot be used, and then removes it', () => {
    withMotion(false)
    render(<Page />)
    const sheet = open()
    expect(sheet.closest('[data-leaving]')).toBeNull()

    close()
    expect(sheet).toBeInTheDocument()
    expect(sheet.closest('[data-leaving]')).toHaveAttribute('inert')

    act(() => vi.advanceTimersByTime(EXIT_MS))
    expect(sheet).not.toBeInTheDocument()
  })

  it('with less motion a closed sheet is gone at once', () => {
    withMotion(true)
    render(<Page />)
    const sheet = open()

    close()

    expect(sheet).not.toBeInTheDocument()
  })

  it('gives the focus back when it closes, and never takes it from the sheet that opens next', () => {
    withMotion(false)
    render(<Page />)
    open()
    close()
    expect(screen.getByRole('button', { name: 'Tilføj' })).toHaveFocus()
    act(() => vi.advanceTimersByTime(EXIT_MS))

    open()
    fireEvent.click(screen.getByRole('button', { name: 'Slet linje' }))
    act(() => vi.advanceTimersByTime(EXIT_MS))

    expect(screen.getByRole('dialog', { name: 'Slet linje?' })).toContainElement(
      document.activeElement as HTMLElement,
    )
    close()
    expect(screen.getByRole('button', { name: 'Tilføj' })).toHaveFocus()
  })

  it('a sheet opened again before the last one is gone starts empty', () => {
    withMotion(false)
    render(<Page />)
    open()
    fireEvent.change(screen.getByLabelText('Tekst'), { target: { value: 'Buket' } })
    close()

    open()

    expect(screen.getByLabelText('Tekst')).toHaveValue('')
    act(() => vi.advanceTimersByTime(EXIT_MS))
    expect(screen.getByRole('dialog', { name: 'Ny linje' })).toBeInTheDocument()
  })

  it('stays as long as the design system says a way out takes', () => {
    const tokens = readFileSync('src/styles/tokens.css', 'utf8')
    expect(tokens).toContain(`--duration-exit: ${EXIT_MS}ms;`)
  })
})
