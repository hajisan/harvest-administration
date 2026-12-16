import { Check } from 'lucide-react'
import { useId } from 'react'
import type { Customer } from '../customers/customersApi'
import { customerLetter } from '../customers/customerText'
import { tagClass } from '../customers/tagColours'
import { FieldError } from '../ui/Field'
import { Icon } from '../ui/Icon'

interface Props {
  customers: readonly Customer[]
  value: string
  onChange(customerId: string): void
  error?: string | null
}

/**
 * «Kunde» as buttons with the letter disc (Sheet in the design system), used when a weighing without
 * an order starts and when a weighing is corrected (US-VE-02).
 */
export function CustomerChoice({ customers, value, onChange, error }: Props) {
  const labelId = useId()
  return (
    <div className="hv-field">
      <span id={labelId} className="label">
        Kunde
      </span>
      <div className="hv-cust-opts" role="radiogroup" aria-labelledby={labelId}>
        {customers.map((customer) => (
          <button
            key={customer.id}
            type="button"
            role="radio"
            aria-checked={customer.id === value}
            className={`hv-cust hv-cust-opt ${tagClass(customer.tagColour)}`}
            onClick={() => onChange(customer.id)}
          >
            <span className="hv-cust-letter" aria-hidden="true">
              {customerLetter(customer.name)}
            </span>
            <span className="app-cust-name">{customer.name}</span>
            <span className="hv-cust-check" aria-hidden="true">
              <Icon icon={Check} />
            </span>
          </button>
        ))}
      </div>
      {error && <FieldError>{error}</FieldError>}
    </div>
  )
}
