import { customerLetter } from '../customers/customerText'

interface Props {
  name: string
  /** `hv-cust-lg` on the weighing screen's save button and headings. */
  large?: boolean
}

/**
 * Which customer a weighing belongs to: the first letter on a disc and the name (CustomerTag in the
 * design system). Customers have no colour of their own yet (US-MD-07), so the tag is neutral.
 */
export function CustomerTag({ name, large = false }: Props) {
  return (
    <span className={`hv-cust app-cust-neutral${large ? ' hv-cust-lg' : ''}`}>
      <span className="hv-cust-letter" aria-hidden="true">
        {customerLetter(name)}
      </span>
      {name}
    </span>
  )
}

/**
 * Only the disc with the customer's first letter, before another kitchen's line in Bestilling, so
 * a cell shows whose line it is without the name. The name is read by screen readers.
 */
export function CustomerLetter({ name }: { name: string }) {
  return (
    <span className="hv-cust app-cust-neutral app-cust-letter-only" title={name}>
      <span className="hv-cust-letter" aria-hidden="true">
        {customerLetter(name)}
      </span>
      <span className="app-visually-hidden">{name}</span>
    </span>
  )
}
