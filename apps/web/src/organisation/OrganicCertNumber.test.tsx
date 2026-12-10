import { render, screen } from '@testing-library/react'
import { describe, expect, it } from 'vitest'
import { OrganicCertNumber } from './OrganicCertNumber'

describe('organic certification number on documents (US-MD-05)', () => {
  it('AC1: shows the number the administrator entered', () => {
    render(<OrganicCertNumber number="DK-ØKO-000" />)

    expect(screen.getByText('Økologinummer: DK-ØKO-000')).toBeInTheDocument()
  })

  it('AC1: shows nothing while the farm has no number', () => {
    const { container } = render(<OrganicCertNumber number={undefined} />)

    expect(container).toBeEmptyDOMElement()
  })
})
