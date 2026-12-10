import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import { CustomerForm } from '../customers/CustomerForm'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
  type CustomersFailure,
} from '../customers/customersApi'
import { failureText } from '../customers/failureText'

interface Props {
  /** Replaced in tests. */
  api?: CustomersApi
}

/** What is being edited: nothing, a new customer, or the customer with this id. */
type Editing = null | 'new' | string

/**
 * Administration: the customers the garden delivers to, and whether each is invoiced (US-MD-02).
 * The list holds archived customers too, so they can be restored, but hides them unless asked.
 */
export function CustomersPage({ api = defaultCustomersApi }: Props) {
  const { sessionEnded } = useAuth()
  const [customers, setCustomers] = useState<Customer[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CustomersFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<CustomersFailure | null>(null)
  const [editing, setEditing] = useState<Editing>(null)
  const [notice, setNotice] = useState<string | null>(null)
  const [showArchived, setShowArchived] = useState(false)

  useEffect(() => {
    let cancelled = false
    api.list(true).then((result) => {
      if (cancelled) return
      if (result.ok) setCustomers(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  function edit(next: Editing) {
    setNotice(null)
    setActionFailure(null)
    setEditing(next)
  }

  function store(customer: Customer, message: string) {
    setCustomers((current) =>
      [...(current ?? []).filter((c) => c.id !== customer.id), customer].sort(byName),
    )
    setEditing(null)
    setActionFailure(null)
    setNotice(message)
  }

  async function setArchived(customer: Customer, archived: boolean) {
    setNotice(null)
    const result = archived ? await api.archive(customer.id) : await api.restore(customer.id)
    if (result.ok) {
      store(
        result.value,
        archived ? `${customer.name} er arkiveret.` : `${customer.name} er genskabt.`,
      )
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  const formProps = {
    onSaved: (customer: Customer) => store(customer, `${customer.name} er gemt.`),
    onCancel: () => setEditing(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  const shown = customers?.filter((customer) => showArchived || !customer.archived) ?? []
  const archivedCount = customers?.filter((customer) => customer.archived).length ?? 0

  return (
    <section aria-labelledby="customers-heading">
      <div className="section-heading">
        <h2 id="customers-heading">Kunder</h2>
        {editing !== 'new' && (
          <button type="button" className="button button-primary" onClick={() => edit('new')}>
            Ny kunde
          </button>
        )}
      </div>

      {notice && (
        <p role="status" className="notice">
          {notice}
        </p>
      )}
      {actionFailure && (
        <p role="alert" className="alert">
          {failureText[actionFailure]}
        </p>
      )}
      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {!customers && !loadFailure && <p className="loading">Indlæser …</p>}

      {editing === 'new' && <CustomerForm save={api.create} {...formProps} />}

      {archivedCount > 0 && (
        <label className="choice archived-toggle">
          <input
            type="checkbox"
            checked={showArchived}
            onChange={(event) => setShowArchived(event.target.checked)}
          />
          Vis arkiverede ({archivedCount})
        </label>
      )}

      {customers && shown.length === 0 && editing !== 'new' && (
        <p>Der er ingen kunder endnu. Opret de restauranter og butikker, der leveres til.</p>
      )}

      {shown.length > 0 && (
        <ul className="container-list">
          {shown.map((customer) =>
            editing === customer.id ? (
              <li key={customer.id}>
                <CustomerForm
                  customer={customer}
                  save={(input) => api.change(customer.id, input)}
                  {...formProps}
                />
              </li>
            ) : (
              <CustomerCard
                key={customer.id}
                customer={customer}
                onEdit={() => edit(customer.id)}
                onArchive={(archived) => setArchived(customer, archived)}
              />
            ),
          )}
        </ul>
      )}
    </section>
  )
}

interface CardProps {
  customer: Customer
  onEdit(): void
  onArchive(archived: boolean): void
}

function CustomerCard({ customer, onEdit, onArchive }: CardProps) {
  const id = `customer-${customer.id}`
  return (
    <li
      className={
        customer.archived
          ? 'container-card crop-card crop-card-archived'
          : 'container-card crop-card'
      }
      aria-labelledby={id}
    >
      <span className="container-summary">
        <strong id={id}>{customer.name}</strong>
        <span className="tags">
          <span className={customer.invoiced ? 'tag' : 'tag tag-inactive'}>
            {customer.invoiced ? 'Faktureres' : 'Faktureres ikke'}
          </span>
          {customer.archived && <span className="tag tag-inactive">Arkiveret</span>}
        </span>
      </span>
      <span className="actions">
        {!customer.archived && (
          <button
            type="button"
            className="button"
            aria-label={`Ret ${customer.name}`}
            onClick={onEdit}
          >
            Ret
          </button>
        )}
        <button
          type="button"
          className="button"
          aria-label={customer.archived ? `Genskab ${customer.name}` : `Arkivér ${customer.name}`}
          onClick={() => onArchive(!customer.archived)}
        >
          {customer.archived ? 'Genskab' : 'Arkivér'}
        </button>
      </span>
    </li>
  )
}

function byName(a: Customer, b: Customer) {
  return a.name.localeCompare(b.name, 'da')
}
