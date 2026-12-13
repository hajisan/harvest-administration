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
