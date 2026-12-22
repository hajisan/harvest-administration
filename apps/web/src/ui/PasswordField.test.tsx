import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it, vi } from 'vitest'
import { PasswordField } from './PasswordField'

function Form({ onSubmit }: { onSubmit(): void }) {
  const [current, setCurrent] = useState('')
  const [next, setNext] = useState('')
  return (
    <form
      onSubmit={(event) => {
        event.preventDefault()
        onSubmit()
      }}
    >
      <PasswordField
        label="Adgangskode"
        name="password"
        autoComplete="current-password"
        value={current}
        onChange={(event) => setCurrent(event.target.value)}
      />
      <PasswordField
        label="Ny adgangskode"
        name="newPassword"
        autoComplete="new-password"
        value={next}
        onChange={(event) => setNext(event.target.value)}
      />
      <button type="submit">Gem</button>
    </form>
  )
}

const current = () => screen.getByLabelText('Adgangskode')
const next = () => screen.getByLabelText('Ny adgangskode')
const eyes = () => screen.getAllByRole('button', { name: /adgangskode$/ })

describe('showing a password (US-AU-05 AC5)', () => {
  it('starts hidden, and a tap on the eye shows and hides what is typed', async () => {
    render(<Form onSubmit={vi.fn()} />)
    await userEvent.type(current(), 'my-password')
    expect(current()).toHaveAttribute('type', 'password')

    await userEvent.click(eyes()[0])
    expect(current()).toHaveAttribute('type', 'text')
    expect(current()).toHaveValue('my-password')
    expect(eyes()[0]).toHaveAccessibleName('Skjul adgangskode')

    await userEvent.click(eyes()[0])
    expect(current()).toHaveAttribute('type', 'password')
    expect(current()).toHaveValue('my-password')
    expect(eyes()[0]).toHaveAccessibleName('Vis adgangskode')
  })

  it('has one eye per field, which says to a screen reader which field it is for', async () => {
    render(<Form onSubmit={vi.fn()} />)
    await userEvent.click(eyes()[1])

    expect(current()).toHaveAttribute('type', 'password')
    expect(next()).toHaveAttribute('type', 'text')
    expect(eyes()[0]).toHaveAccessibleDescription('Adgangskode')
    expect(eyes()[1]).toHaveAccessibleDescription('Ny adgangskode')
  })

  it('does not submit the form or take the focus from the field', async () => {
    const onSubmit = vi.fn()
    render(<Form onSubmit={onSubmit} />)
    await userEvent.type(current(), 'my-password')
    await userEvent.click(eyes()[0])

    expect(onSubmit).not.toHaveBeenCalled()
    expect(current()).toHaveFocus()
  })

  it.each([
    ['the button', () => userEvent.click(screen.getByRole('button', { name: 'Gem' }))],
    ['Enter', () => userEvent.type(next(), '{Enter}')],
  ])('hides every password when the form is submitted with %s', async (_, submit) => {
    const onSubmit = vi.fn()
    render(<Form onSubmit={onSubmit} />)
    await userEvent.click(eyes()[0])
    await userEvent.click(eyes()[1])

    await submit()

    expect(onSubmit).toHaveBeenCalledOnce()
    expect(current()).toHaveAttribute('type', 'password')
    expect(next()).toHaveAttribute('type', 'password')
  })

  it('keeps what the device’s password suggestions go by, also while it is shown', async () => {
    render(<Form onSubmit={vi.fn()} />)
    await userEvent.click(eyes()[1])

    expect(next()).toHaveAttribute('autocomplete', 'new-password')
    expect(next()).toHaveAttribute('name', 'newPassword')
  })
})
