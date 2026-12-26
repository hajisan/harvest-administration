import type { Customer } from '../customers/customersApi'
import { CustomerDisc } from '../ui/CustomerTag'
import { Switch } from '../ui/Switch'
import { deliveredByGardener } from './feeText'

interface Props {
  customers: readonly Customer[]
  setFor: ReadonlySet<string>
  onChange(customer: Customer, set: boolean): void
}

/**
 * «Restaurant B leveret af gartner»: one switch per customer that can get the delivery fee, in the
 * header of Vejning (US-PR-07 AC2, the style guide's Switch and PageHeader). It applies to the
 * customer for the whole day, so it can be set before the first and after the last weighing.
 */
export function DeliverySwitches({ customers, setFor, onChange }: Props) {
  return (
    <span className="app-delivery-switches">
      {customers.map((customer) => (
        <Switch
          key={customer.id}
          checked={setFor.has(customer.id)}
          onChange={(set) => onChange(customer, set)}
        >
          <CustomerDisc customer={customer} />
          {deliveredByGardener(customer.name)}
        </Switch>
      ))}
    </span>
  )
}
