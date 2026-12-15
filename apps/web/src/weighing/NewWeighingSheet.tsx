import { Check } from 'lucide-react'
import { useId, useState, type FormEvent } from 'react'
import type { Crop } from '../crops/cropsApi'
import { cropLabel } from '../crops/cropText'
import type { Customer } from '../customers/customersApi'
import { customerLetter } from '../customers/customerText'
import { tagClass } from '../customers/tagColours'
import { FieldError } from '../ui/Field'
import { Icon } from '../ui/Icon'
import { SelectButton } from '../ui/SelectButton'
import { Sheet } from '../ui/Sheet'

/** The crop and the customer of a weighing that has no order. */
export interface DirectLine {
  cropId: string
  customerId: string
}

interface Props {
  /** The crops that can be chosen, sorted. */
  crops: readonly Crop[]
  /** The customers that can be chosen. */
  customers: readonly Customer[]
  onStart(line: DirectLine): void
  onClose(): void
}

const NO_CROP = ''

/**
 * "Ny vejning uden bestilling" (Sheet in the design system): the crop from a menu, because there are
 * more than six, and the customer with buttons with the letter disc. Weighing starts after that.
 */
export function NewWeighingSheet({ crops, customers, onStart, onClose }: Props) {
  const [cropId, setCropId] = useState(NO_CROP)
  // With one customer there is nothing to choose.
  const [customerId, setCustomerId] = useState(customers.length === 1 ? customers[0].id : '')
  const [tried, setTried] = useState(false)
  const customerLabelId = useId()

  function start(event: FormEvent) {
    event.preventDefault()
    setTried(true)
    if (cropId !== NO_CROP && customerId !== '') onStart({ cropId, customerId })
  }

  const customerError = tried && customerId === '' ? 'Vælg kunden.' : null
  return (
    <Sheet title="Ny vejning uden bestilling" onClose={onClose}>
      <form className="app-form" noValidate onSubmit={start}>
        <SelectButton
          label="Afgrøde"
          value={cropId}
          options={[
            { value: NO_CROP, label: 'Vælg afgrøde', disabled: true },
            ...crops.map((crop) => ({ value: crop.id, label: cropLabel(crop) })),
          ]}
          onChange={setCropId}
          error={tried && cropId === NO_CROP ? 'Vælg afgrøden.' : null}
        />
        <div className="hv-field">
          <span id={customerLabelId} className="label">
            Kunde
          </span>
          <div className="hv-cust-opts" role="radiogroup" aria-labelledby={customerLabelId}>
            {customers.map((customer) => (
              <button
                key={customer.id}
                type="button"
                role="radio"
                aria-checked={customer.id === customerId}
                className={`hv-cust hv-cust-opt ${tagClass(customer.tagColour)}`}
                onClick={() => setCustomerId(customer.id)}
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
          {customerError && <FieldError>{customerError}</FieldError>}
        </div>
        <div className="hv-sheet-actions">
          <button type="submit" className="hv-btn hv-btn-primary hv-btn-lg">
            Start vejning
          </button>
        </div>
      </form>
    </Sheet>
  )
}
