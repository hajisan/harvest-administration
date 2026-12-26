import { render, screen } from '@testing-library/react'
import userEvent from '@testing-library/user-event'
import { useState } from 'react'
import { describe, expect, it } from 'vitest'
import { Popover } from './Popover'

function Opener({ isPhone }: { isPhone: boolean }) {
  const [anchor, setAnchor] = useState<HTMLElement | null>(null)
  return (
    <>
      <button type="button" onClick={(event) => setAnchor(event.currentTarget)}>
        Sæt pris
      </button>
      {anchor && (
        <Popover
          anchor={anchor}
          labelledBy="title"
          isPhone={isPhone}
          className="hv-price-panel"
          sheetClassName="hv-price-panel-sheet"
          onClose={() => setAnchor(null)}
        >
          <b id="title">Pris for Squash</b>
          <button type="button">Gem pris</button>
        </Popover>
      )}
    </>
  )
}

describe('Popover', () => {
  it.each([false, true])(
    'moves focus in and back to the anchor with Esc (phone: %s)',
    async (isPhone) => {
      render(<Opener isPhone={isPhone} />)

      await userEvent.click(screen.getByRole('button', { name: 'Sæt pris' }))
      expect(screen.getByRole('dialog', { name: 'Pris for Squash' })).toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Gem pris' })).toHaveFocus()

      await userEvent.keyboard('{Escape}')
      expect(screen.queryByRole('dialog')).not.toBeInTheDocument()
      expect(screen.getByRole('button', { name: 'Sæt pris' })).toHaveFocus()
    },
  )
})
