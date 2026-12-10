import { useState, type FormEvent } from 'react'
import type { Customer, CustomerInput, CustomersFailure, CustomersResult } from './customersApi'
import { failureText } from './failureText'

/** Matches the API's limit, so most mistakes are caught before the request. */
const MAX_NAME_LENGTH = 60

interface Props {
  /** The customer being changed, or undefined for a new one. */
  customer?: Customer
  save(input: CustomerInput): Promise<CustomersResult<Customer>>
  onSaved(customer: Customer): void
  onCancel(): void
  onSessionEnded(): void
}

/** Creates or changes a customer: its name and whether it is invoiced. */
export function CustomerForm({ customer, save, onSaved, onCancel, onSessionEnded }: Props) {
  const [name, setName] = useState(customer?.name ?? '')
  // Most customers are invoiced, so a new one starts as invoiced.
  const [invoiced, setInvoiced] = useState(customer?.invoiced ?? true)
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
    const result = await save({ name: name.trim(), invoiced })
    setSubmitting(false)
    if (result.ok) onSaved(result.value)
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  return (
    <form onSubmit={handleSubmit} className="form panel" aria-label={title} noValidate>
      <h3>{title}</h3>
      <label className="field">
        <span>Navn</span>
        <input
          name="name"
          autoComplete="off"
          required
          maxLength={MAX_NAME_LENGTH}
          aria-invalid={failure === 'name-missing' || failure === 'name-taken'}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="choices">
        <label className="choice">
          <input
            type="checkbox"
            name="invoiced"
            checked={invoiced}
            onChange={(event) => setInvoiced(event.target.checked)}
          />
          Faktureres
        </label>
        <small>Kun kunder, der faktureres, får en månedsopgørelse.</small>
      </div>
      {failure && (
        <p role="alert" className="alert">
          {failure === 'name-missing' ? 'Skriv kundens navn.' : failureText[failure]}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem'}
        </button>
        <button type="button" className="button" onClick={onCancel}>
          Annuller
        </button>
      </div>
    </form>
  )
}
