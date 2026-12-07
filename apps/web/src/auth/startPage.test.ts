import { describe, expect, it } from 'vitest'
import { startPageFor } from './startPage'

describe('startPageFor', () => {
  it('sends a gardener to the gardener start page', () => {
    expect(startPageFor(['GARDENER'])).toBe('/gartner')
  })

  it('sends a kitchen user to the kitchen start page', () => {
    expect(startPageFor(['KITCHEN'])).toBe('/koekken')
  })

  it('sends an admin to the admin start page', () => {
    expect(startPageFor(['ADMIN'])).toBe('/admin')
  })

  it('prefers the gardener page for a gardener who is also admin', () => {
    expect(startPageFor(['GARDENER', 'ADMIN'])).toBe('/gartner')
  })

  it('sends a user without roles to a page that explains it', () => {
    expect(startPageFor([])).toBe('/ingen-adgang')
  })
})
