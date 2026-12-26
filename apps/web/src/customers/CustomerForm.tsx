import { TriangleAlert } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { Banner, FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Switch } from '../ui/Switch'
import { TagColourPicker } from '../ui/TagColourPicker'
import type { Customer, CustomerInput, CustomersFailure, CustomersResult } from './customersApi'
import { failureText } from './failureText'
import { firstFreeColour, type TaggedCustomer } from './tagColours'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 60

interface Props {
  /** The customer being changed, or undefined for a new one. */
  customer?: Customer
  /** The other active customers, whose colours cannot be chosen (US-MD-07). */
  others: readonly TaggedCustomer[]
  save(input: CustomerInput): Promise<CustomersResult<Customer>>
  onSaved(customer: Customer): void
  onCancel(): void
  onSessionEnded(): void
}

/**
 * Creates or changes a customer: its name, whether it is invoiced, whether it can be charged a
 * delivery fee (US-PR-07 AC8), and its tag's colour.
 */
export function CustomerForm({ customer, others, save, onSaved, onCancel, onSessionEnded }: Props) {
  const [name, setName] = useState(customer?.name ?? '')
  // Most customers are invoiced, so a new one starts as invoiced.
  const [invoiced, setInvoiced] = useState(customer?.invoiced ?? true)
  const [deliveryFeeApplies, setDeliveryFeeApplies] = useState(
    customer?.deliveryFeeApplies ?? false,
  )
  // A new customer is offered the first free colour, as the API would give it.
  const [tagColour, setTagColour] = useState(
    () => customer?.tagColour ?? firstFreeColour(others.map((other) => other.tagColour)),
  )
  const [failure, setFailure] = useState<CustomersFailure | 'name-missing' | null>(null)
  const [submitting, setSubmitting] = useState(false)
  const title = customer ? `Ret ${customer.name}` : 'Ny kunde'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setFailure('name-missing')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save({ name: name.trim(), invoiced, deliveryFeeApplies, tagColour })
    setSubmitting(false)
    if (result.ok) onSaved(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  const nameError =
    failure === 'name-missing'
      ? 'Skriv kundens navn.'
      : failure === 'name-taken'
        ? failureText['name-taken']
        : null

  // The name's own problems stand at the field, and «too many» already stands where the colours are.
  const bannerFailure =
    failure === 'name-missing' || nameError || (failure === 'too-many' && !tagColour)
      ? null
      : failure

  return (
    <form onSubmit={handleSubmit} className="app-form" aria-label={title} noValidate>
      <h3 className="title-2">{title}</h3>
      <Field
        label="Navn"
        name="name"
        autoComplete="off"
        required
        maxLength={MAX_NAME_LENGTH}
        error={nameError}
        value={name}
        onChange={(event) => setName(event.target.value)}
      />
      <div className="app-choice">
        <Switch checked={invoiced} onChange={setInvoiced}>
          Faktureres hver måned
        </Switch>
        <small className="app-muted">Kun kunder, der faktureres, får en månedsopgørelse.</small>
      </div>
      <div className="app-choice">
        <Switch checked={deliveryFeeApplies} onChange={setDeliveryFeeApplies}>
          Kan få leveringsgebyr
        </Switch>
        <small className="app-muted">
          Vejning viser en kontakt til leveringen, og månedsopgørelsen viser leveringsdagene. Gælder
          kun kunder, der faktureres.
        </small>
      </div>
      {tagColour ? (
        <TagColourPicker name={name} value={tagColour} onChange={setTagColour} others={others} />
      ) : (
        <Banner tone="warn" icon={TriangleAlert}>
          {failureText['too-many']}
        </Banner>
      )}
      {bannerFailure && (
        <FailureBanner offline={bannerFailure === 'unavailable'}>
          {failureText[bannerFailure]}
        </FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem kunde'}
        </Button>
        <Button onClick={onCancel}>Annuller</Button>
      </span>
    </form>
  )
}
