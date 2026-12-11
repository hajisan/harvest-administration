import { act, fireEvent, render, screen } from '@testing-library/react'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { TOAST_MS, ToastProvider } from './Toast'
import { useToast } from './toastContext'

function SaveButton({ message }: { message: string }) {
  const showToast = useToast()
  return (
    <button type="button" onClick={() => showToast(message)}>
      Gem
    </button>
  )
}

function renderWithToast(message = 'Kasse er gemt') {
  render(
    <ToastProvider>
      <SaveButton message={message} />
    </ToastProvider>,
  )
}

describe('Toast', () => {
  beforeEach(() => {
    vi.useFakeTimers()
  })

  afterEach(() => {
    vi.useRealTimers()
  })

  it('confirms an action as a status for screen readers', () => {
    renderWithToast()

    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))

    expect(screen.getByRole('status')).toHaveTextContent('Kasse er gemt')
    expect(screen.queryByRole('button', { name: /Fortryd/ })).not.toBeInTheDocument()
  })

  it('disappears after five seconds', () => {
    renderWithToast()
    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))

    act(() => vi.advanceTimersByTime(TOAST_MS - 1))
    expect(screen.getByRole('status')).toBeInTheDocument()
    act(() => vi.advanceTimersByTime(1))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('stays while a finger or the pointer is on it', () => {
    renderWithToast()
    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))

    fireEvent.pointerEnter(screen.getByRole('status'))
    act(() => vi.advanceTimersByTime(TOAST_MS * 2))
    expect(screen.getByRole('status')).toBeInTheDocument()

    fireEvent.pointerLeave(screen.getByRole('status'))
    act(() => vi.advanceTimersByTime(TOAST_MS))
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('gives a new confirmation its own five seconds', () => {
    renderWithToast()
    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))
    act(() => vi.advanceTimersByTime(TOAST_MS - 1000))

    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))
    act(() => vi.advanceTimersByTime(TOAST_MS - 1))

    expect(screen.getByRole('status')).toBeInTheDocument()
  })
})
