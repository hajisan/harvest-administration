import type { Container } from '../containers/containersApi'
import type { Fraction } from '../containers/fractions'
import type { OrderCrop } from './ordersApi'

/** A number of one container, as on an order line. */
export interface Quantity {
  containerCount: number
  containerId: string
}

const ONE: Fraction = { numerator: 1, denominator: 1 }

function reduced({ numerator, denominator }: Fraction): Fraction {
  const divisor = gcd(Math.abs(numerator), Math.abs(denominator)) || 1
  const sign = denominator < 0 ? -1 : 1
  return { numerator: (sign * numerator) / divisor, denominator: (sign * denominator) / divisor }
}

function gcd(a: number, b: number): number {
  return b === 0 ? a : gcd(b, a % b)
}

export function plus(a: Fraction, b: Fraction): Fraction {
  return reduced({
    numerator: a.numerator * b.denominator + b.numerator * a.denominator,
    denominator: a.denominator * b.denominator,
  })
}

export function times(a: Fraction, b: Fraction): Fraction {
  return reduced({
    numerator: a.numerator * b.numerator,
    denominator: a.denominator * b.denominator,
  })
}

function dividedBy(a: Fraction, b: Fraction): Fraction {
  return times(a, { numerator: b.denominator, denominator: b.numerator })
}

export function isBelowZero(fraction: Fraction): boolean {
  return fraction.numerator * fraction.denominator < 0
}

export function negated(fraction: Fraction): Fraction {
  return { numerator: -fraction.numerator, denominator: fraction.denominator }
}

/**
 * How many `to` containers one `from` counts as, or null when they cannot be converted (D9 in
 * docs/design/data-model.md). The API decides what is left; this mirrors its ContainerConversion so
 * the panel can show what a change would leave before it is saved.
 */
export function factor(
  from: string,
  to: string,
  containers: ReadonlyMap<string, Container>,
): Fraction | null {
  if (from === to) return ONE
  const fromCountsAs = containers.get(from)?.countsAs
  const toCountsAs = containers.get(to)?.countsAs
  if (fromCountsAs?.containerId === to) return reduced(fromCountsAs)
  if (toCountsAs?.containerId === from) return dividedBy(ONE, toCountsAs)
  if (fromCountsAs && toCountsAs && fromCountsAs.containerId === toCountsAs.containerId) {
    return dividedBy(fromCountsAs, toCountsAs)
  }
  return null
}

/** The quantities in the plan's container added together. Others are left out. */
function sum(
  quantities: readonly Quantity[],
  planContainerId: string,
  containers: ReadonlyMap<string, Container>,
): Fraction {
  return quantities.reduce<Fraction>(
    (total, quantity) => {
      const each = factor(quantity.containerId, planContainerId, containers)
      if (!each) return total
      return plus(total, times(each, { numerator: quantity.containerCount, denominator: 1 }))
    },
    { numerator: 0, denominator: 1 },
  )
}

/**
 * What would be left to order if the kitchen's saved lines in the cell were replaced by the draft:
 * the API's number with the saved lines added back and the draft subtracted. Undefined when the
 * plan has no quantity for the crop.
 */
export function leftAfter(
  crop: OrderCrop,
  saved: readonly Quantity[],
  draft: readonly Quantity[],
  containers: ReadonlyMap<string, Container>,
): Fraction | undefined {
  if (!crop.left || !crop.planContainerId) return undefined
  const back = sum(saved, crop.planContainerId, containers)
  const taken = sum(draft, crop.planContainerId, containers)
  return plus(plus(crop.left, back), negated(taken))
}
