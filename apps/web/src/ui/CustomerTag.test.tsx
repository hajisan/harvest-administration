import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { CustomerFilter } from './CustomerFilter'
import { CustomerDisc, CustomerLetter, CustomerTag } from './CustomerTag'
import { LineHeader } from './LineHeader'

const restaurantA = { name: 'Restaurant A', tagColour: 'KOBBER' as const }

describe('customer tag (US-MD-07)', () => {
  it("AC1: shows the first letter and the name in the customer's colour", () => {
    const { container } = render(<CustomerTag customer={restaurantA} />)

    const tag = container.querySelector('.hv-cust')
    expect(tag).toHaveClass('hv-cust-kobber')
    expect(tag).toHaveTextContent('RRestaurant A')
  })

  it("AC1: the disc alone has the customer's colour too", () => {
    const { container } = render(
      <>
        <CustomerLetter customer={restaurantA} />
        <CustomerDisc customer={restaurantA} />
      </>,
    )

    expect(container.querySelector('.app-cust-letter-only')).toHaveClass('hv-cust-kobber')
    expect(container.querySelector('.hv-disc-kobber')).toHaveTextContent('R')
  })

  it("AC1: the filter's disc has the customer's colour", () => {
    const { container } = render(
      <CustomerFilter
        customers={[{ id: 'a', ...restaurantA, count: 2 }]}
        chosen={null}
        onChoose={() => undefined}
        countLabel={(customer) => customer.name}
      />,
    )

    expect(screen.getByRole('button', { name: 'Restaurant A' })).toBeInTheDocument()
    expect(container.querySelector('.hv-disc-kobber')).toHaveTextContent('R')
  })

  it("AC1: the line header has the customer's colour, and stays neutral without a customer", () => {
    const { container } = render(
      <>
        <LineHeader title="Squash" context="Til Restaurant A" letter="R" colour="KOBBER" />
        <LineHeader title="Squash" context="Squash, sæson uge 30–40" letter="S" />
      </>,
    )

    const discs = container.querySelectorAll('.hv-linehead .hv-cust-letter')
    expect(discs[0]).toHaveClass('hv-disc-kobber')
    expect(discs[1]).toHaveClass('app-disc-neutral')
  })

  it('a customer that cannot be found is a neutral dash', () => {
    const { container } = render(<CustomerTag customer={undefined} />)

    expect(container.querySelector('.hv-cust')).toHaveClass('app-cust-neutral')
    expect(container.querySelector('.hv-cust')).toHaveTextContent('––')
  })
})
