import { customerLetter } from '../customers/customerText'
import { discClass, tagClass, type TagColour, type TaggedCustomer } from '../customers/tagColours'

/**
 * The customer, or undefined when it could not be found: then the tag is a neutral «–». A name
 * without a colour, e.g. a total whose customer is missing from the list, is shown neutral too.
 */
type Shown = { name: string; tagColour?: TagColour } | undefined

interface Props {
  customer: Shown
  /** `hv-cust-lg` on the weighing screen's save button and headings. */
  large?: boolean
}

/** The tag's class: the customer's own colour, or neutral when the customer is unknown. */
function colourClass(customer: Shown): string {
  return customer?.tagColour ? tagClass(customer.tagColour) : 'app-cust-neutral'
}

/**
 * Which customer a weighing, order or total belongs to: the first letter on a disc and the name,
 * in the customer's own colour (CustomerTag in the design system, US-MD-07).
 */
export function CustomerTag({ customer, large = false }: Props) {
  const name = customer?.name ?? '–'
  return (
    <span className={`hv-cust ${colourClass(customer)}${large ? ' hv-cust-lg' : ''}`}>
      <span className="hv-cust-letter" aria-hidden="true">
        {customerLetter(name)}
      </span>
      {name}
    </span>
  )
}

/**
 * Only the disc with the customer's first letter, e.g. before another kitchen's line in Bestilling,
 * so a cell shows whose line it is without the name. The name is read by screen readers.
 */
export function CustomerLetter({ customer }: { customer: Shown }) {
  const name = customer?.name ?? '–'
  return (
    <span className={`hv-cust ${colourClass(customer)} app-cust-letter-only`} title={name}>
      <span className="hv-cust-letter" aria-hidden="true">
        {customerLetter(name)}
      </span>
      <span className="app-visually-hidden">{name}</span>
    </span>
  )
}

/**
 * The disc alone, without the tag's light surface, e.g. in a filter button or a list row
 * (`hv-disc-<colour>` in the design system). Decorative: the name is always next to it.
 */
export function CustomerDisc({ customer }: { customer: TaggedCustomer }) {
  return (
    <span className={`hv-cust-letter ${discClass(customer.tagColour)}`} aria-hidden="true">
      {customerLetter(customer.name)}
    </span>
  )
}
