import type { TagColour } from '../customers/tagColours'
import { CustomerDisc } from './CustomerTag'

export interface FilterCustomer {
  id: string
  name: string
  tagColour: TagColour
  /** The number on the button, e.g. lines not harvested yet. */
  count: number
}

interface Props {
  customers: readonly FilterCustomer[]
  /** The chosen customer, or null for «Alle». */
  chosen: string | null
  onChoose(customerId: string | null): void
  /** The full name and the number for screen readers: "Restaurant A, 2 ikke høstet". */
  countLabel(customer: FilterCustomer): string
}

/**
 * Filters a list on one customer (CustomerFilter in the design system): «Alle» and one button per
 * customer with the letter disc in the customer's colour and a number.
 */
export function CustomerFilter({ customers, chosen, onChoose, countLabel }: Props) {
  return (
    <div className="hv-custfilter" role="group" aria-label="Kunde">
      <button type="button" aria-pressed={chosen === null} onClick={() => onChoose(null)}>
        Alle
      </button>
      {customers.map((customer) => (
        <button
          key={customer.id}
          type="button"
          aria-pressed={chosen === customer.id}
          aria-label={countLabel(customer)}
          onClick={() => onChoose(customer.id)}
        >
          <CustomerDisc customer={customer} />
          {customer.count}
        </button>
      ))}
    </div>
  )
}

interface NamedProps {
  customers: readonly TaggedCustomerWithId[]
  /** The chosen customer. There is always one: the variant has no «Alle». */
  chosen: string
  onChoose(customerId: string): void
  /** What the row chooses, for screen readers: «Kundepris for». */
  label: string
}

type TaggedCustomerWithId = { id: string; name: string; tagColour: TagColour }

/**
 * CustomerFilter's variant on Priser: the buttons choose whose prices are shown. There is no
 * «Alle», and each button has the letter disc and the customer's full name instead of a number,
 * 48px high and as wide as the name needs. The row scrolls sideways when the names do not fit.
 */
export function NamedCustomerFilter({ customers, chosen, onChoose, label }: NamedProps) {
  return (
    <div className="hv-custfilter app-custfilter-named" role="group" aria-label={label}>
      {customers.map((customer) => (
        <button
          key={customer.id}
          type="button"
          aria-pressed={chosen === customer.id}
          onClick={() => onChoose(customer.id)}
        >
          <CustomerDisc customer={customer} />
          {customer.name}
        </button>
      ))}
    </div>
  )
}
