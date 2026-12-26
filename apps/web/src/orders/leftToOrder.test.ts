import { describe, expect, it } from 'vitest'
import type { Container } from '../containers/containersApi'
import { factor, leftAfter } from './leftToOrder'
import type { OrderCrop } from './ordersApi'

const containers = new Map<string, Container>([
  ['crate', { id: 'crate', name: 'Kasse', icon: 'CRATE', tareGrams: 900 }],
  [
    'half-crate',
    {
      id: 'half-crate',
      name: 'Halv kasse',
      icon: 'LOW_CRATE',
      tareGrams: 600,
      countsAs: { containerId: 'crate', numerator: 1, denominator: 2 },
    },
  ],
  [
    'third-crate',
    {
      id: 'third-crate',
      name: 'Tredjedel kasse',
      icon: 'LOW_CRATE',
      tareGrams: 500,
      countsAs: { containerId: 'crate', numerator: 1, denominator: 3 },
    },
  ],
  ['bucket', { id: 'bucket', name: 'Spand', icon: 'BUCKET', tareGrams: 300 }],
])

function crop(left: { numerator: number; denominator: number }): OrderCrop {
  return {
    itemId: 'item',
    cropId: 'spinach',
    status: 'IN_SEASON',
    planContainerCount: 4,
    planContainerId: 'crate',
    left,
    orderable: true,
    prices: [],
    lines: [],
  }
}

describe('containers counted as another (D9, as the API counts them)', () => {
  it('counts a half crate as ½ crate and a crate as 2 half crates', () => {
    expect(factor('half-crate', 'crate', containers)).toEqual({ numerator: 1, denominator: 2 })
    expect(factor('crate', 'half-crate', containers)).toEqual({ numerator: 2, denominator: 1 })
  })

  it('counts a half crate as 1½ third crates, through the crate both count as', () => {
    expect(factor('half-crate', 'third-crate', containers)).toEqual({
      numerator: 3,
      denominator: 2,
    })
  })

  it('cannot count a bucket as a crate', () => {
    expect(factor('bucket', 'crate', containers)).toBeNull()
  })
})

describe('what is left while the panel is edited (US-BE-01 AC3, AC12)', () => {
  it('AC12: from 4 crates, 2 crates and 1 half crate leave 1½', () => {
    expect(
      leftAfter(
        crop({ numerator: 4, denominator: 1 }),
        [],
        [
          { containerCount: 2, containerId: 'crate' },
          { containerCount: 1, containerId: 'half-crate' },
        ],
        containers,
      ),
    ).toEqual({ numerator: 3, denominator: 2 })
  })

  it('adds the saved lines back before the draft replaces them', () => {
    const saved = [{ containerCount: 1, containerId: 'crate' }]
    expect(
      leftAfter(
        crop({ numerator: 3, denominator: 1 }),
        saved,
        [{ containerCount: 2, containerId: 'crate' }],
        containers,
      ),
    ).toEqual({ numerator: 2, denominator: 1 })
  })

  it('AC3: more than the plan goes below zero', () => {
    expect(
      leftAfter(
        crop({ numerator: 1, denominator: 2 }),
        [],
        [{ containerCount: 2, containerId: 'crate' }],
        containers,
      ),
    ).toEqual({ numerator: -3, denominator: 2 })
  })

  it('AC12: a line in a bucket is not subtracted', () => {
    expect(
      leftAfter(
        crop({ numerator: 4, denominator: 1 }),
        [],
        [{ containerCount: 3, containerId: 'bucket' }],
        containers,
      ),
    ).toEqual({ numerator: 4, denominator: 1 })
  })

  it('is undefined when the plan has no quantity', () => {
    const noQuantity: OrderCrop = { ...crop({ numerator: 0, denominator: 1 }), left: undefined }
    expect(leftAfter(noQuantity, [], [], containers)).toBeUndefined()
  })
})
