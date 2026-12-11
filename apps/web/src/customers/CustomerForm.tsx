import { useState, type FormEvent } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Switch } from '../ui/Switch'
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

  const nameError =
    failure === 'name-missing'
      ? 'Skriv kundens navn.'
      : failure === 'name-taken'
        ? failureText['name-taken']
        : null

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
      {failure && failure !== 'name-missing' && !nameError && (
        <FailureBanner offline={failure === 'unavailable'}>{failureText[failure]}</FailureBanner>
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
