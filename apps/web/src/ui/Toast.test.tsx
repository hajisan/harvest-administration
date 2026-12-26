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

function CloseButton({ onUndo }: { onUndo(): void }) {
  const showToast = useToast()
  return (
    <button
      type="button"
      onClick={() => showToast('Spinat er afsluttet', { label: 'Fortryd', onSelect: onUndo })}
    >
      Afslut
    </button>
  )
}

describe('Toast', () => {
  it('offers «Fortryd» when the action can be undone, and closes when it is chosen', () => {
    const undo = vi.fn()
    render(
      <ToastProvider>
        <CloseButton onUndo={undo} />
      </ToastProvider>,
    )

    fireEvent.click(screen.getByRole('button', { name: 'Afslut' }))
    fireEvent.click(screen.getByRole('button', { name: 'Fortryd' }))

    expect(undo).toHaveBeenCalledTimes(1)
    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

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

  it('has a close button with a name, which closes it before the five seconds (#162)', () => {
    renderWithToast()
    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))

    fireEvent.click(screen.getByRole('button', { name: 'Luk besked' }))

    expect(screen.queryByRole('status')).not.toBeInTheDocument()
  })

  it('a toast after one that was closed with the pointer on it still disappears by itself (#162)', () => {
    renderWithToast()
    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))
    fireEvent.pointerEnter(screen.getByRole('status'))
    fireEvent.click(screen.getByRole('button', { name: 'Luk besked' }))

    fireEvent.click(screen.getByRole('button', { name: 'Gem' }))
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
