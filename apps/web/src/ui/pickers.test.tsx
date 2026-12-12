import { fireEvent, render, screen } from '@testing-library/react'
import { CircleCheck, CirclePause } from 'lucide-react'
import { describe, expect, it, vi } from 'vitest'
import { ContainerPicker } from './ContainerPicker'
import { StatusPicker } from './StatusPicker'
import { Stepper } from './Stepper'

describe('StatusPicker', () => {
  it('is a radio group whose tiles say the full word to screen readers', () => {
    const onChange = vi.fn()
    render(
      <StatusPicker
        label="Status i uge 50"
        options={[
          { value: 'IN_SEASON', label: 'I sæson', tile: 'I sæson', icon: CircleCheck },
          { value: 'PAUSE', label: 'Pause', tile: 'Pause', icon: CirclePause },
        ]}
        value="IN_SEASON"
        onChange={onChange}
      />,
    )

    expect(screen.getByRole('radio', { name: 'I sæson' })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: 'I sæson' }))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('radio', { name: 'Pause' }))
    expect(onChange).toHaveBeenCalledWith('PAUSE')
  })
})

describe('ContainerPicker', () => {
  it('ticks the chosen container and reports another choice', () => {
    const onChange = vi.fn()
    render(
      <ContainerPicker
        label="Beholder"
        choices={[
          { id: 'crate', name: 'Kasse', sub: 'Tara 900 g', drawing: null },
          { id: 'bag', name: 'Pose', sub: 'Tara 10 g', drawing: null },
        ]}
        value="crate"
        onChange={onChange}
      />,
    )

    expect(screen.getByRole('radio', { name: /Kasse/ })).toBeChecked()
    fireEvent.click(screen.getByRole('radio', { name: /Pose/ }))
    expect(onChange).toHaveBeenCalledWith('bag')
  })
})

describe('Stepper', () => {
  it('counts in whole steps and never below the minimum', () => {
    const onChange = vi.fn()
    render(<Stepper label="Antal × kasse" last="Uge 49: 5 × kasse" value={1} onChange={onChange} />)

    expect(screen.getByRole('group', { name: 'Antal × kasse' })).toHaveTextContent(
      'Uge 49: 5 × kasse',
    )
    fireEvent.click(screen.getByRole('button', { name: 'Færre' }))
    expect(onChange).not.toHaveBeenCalled()
    fireEvent.click(screen.getByRole('button', { name: 'Flere' }))
    expect(onChange).toHaveBeenCalledWith(2)
  })
})
