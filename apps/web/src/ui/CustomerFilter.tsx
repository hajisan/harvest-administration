import { customerLetter } from '../customers/customerText'

export interface FilterCustomer {
  id: string
  name: string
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
 * customer with the letter disc and a number. Customers have no colour yet (US-MD-07), so the disc
 * is neutral.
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
          <span className="hv-cust-letter app-disc-neutral" aria-hidden="true">
            {customerLetter(customer.name)}
          </span>
          {customer.count}
        </button>
      ))}
    </div>
  )
}
