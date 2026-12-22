import { Store } from 'lucide-react'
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
import { FailureBanner } from '../ui/Banner'
import { AddButton } from '../ui/AddButton'
import { Button } from '../ui/Button'
import { CustomerDisc } from '../ui/CustomerTag'
import { EmptyState } from '../ui/EmptyState'
import { ListDetail } from '../ui/ListDetail'
import { ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { Switch } from '../ui/Switch'
import { useToast } from '../ui/toastContext'

interface Props {
  /** Replaced in tests. */
  api?: CustomersApi
}

/** What is shown in the detail panel: nothing, a new customer, or the customer with this id. */
type Chosen = null | 'new' | string

/**
 * Administration: the customers the garden delivers to, whether each is invoiced (US-MD-02), and
 * the colour of each one's tag (US-MD-07). The list holds archived customers too, so they can be
 * restored, but hides them unless asked.
 */
export function CustomersPage({ api = defaultCustomersApi }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const [customers, setCustomers] = useState<Customer[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<CustomersFailure | null>(null)
  const [actionFailure, setActionFailure] = useState<CustomersFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)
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

  function choose(next: Chosen) {
    setActionFailure(null)
    setChosen(next)
  }

  function store(customer: Customer, message: string) {
    setCustomers((current) =>
      [...(current ?? []).filter((c) => c.id !== customer.id), customer].sort(byName),
    )
    // An archived customer leaves the list unless archived ones are shown.
    setChosen(customer.archived && !showArchived ? null : customer.id)
    setActionFailure(null)
    showToast(message)
  }

  async function setArchived(customer: Customer, archived: boolean) {
    setActionFailure(null)
    const result = archived ? await api.archive(customer.id) : await api.restore(customer.id)
    if (result.ok) {
      store(result.value, `${customer.name} er ${archived ? 'arkiveret' : 'genskabt'}`)
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setActionFailure(result.reason)
  }

  const shown = customers?.filter((customer) => showArchived || !customer.archived) ?? []
  const archivedCount = customers?.filter((customer) => customer.archived).length ?? 0
  const selected = customers?.find((customer) => customer.id === chosen)
  // Only active customers occupy a colour, and a customer never blocks its own.
  const others = (customers ?? []).filter(
    (customer) => !customer.archived && customer.id !== selected?.id,
  )
  const formProps = {
    others,
    onSaved: (customer: Customer) => store(customer, `${customer.name} er gemt`),
    onCancel: () => choose(null),
    onSessionEnded: () => sessionEnded('session-ended'),
  }

  return (
    <section aria-labelledby="customers-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="customers-heading"
        title="Kunder"
        actions={
          // Only once the list is read, because the form opens next to it.
          customers && <AddButton label="Ny kunde" onClick={() => choose('new')} />
        }
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!customers && !loadFailure && <Loading text="Henter kunderne …" />}

      {customers && customers.length === 0 && chosen !== 'new' && (
        <EmptyState icon={Store} title="Ingen kunder endnu">
          Opret de restauranter og butikker, der leveres til.
        </EmptyState>
      )}

      {customers && (customers.length > 0 || chosen === 'new') && (
        <ListDetail
          listLabel="Kunder"
          listTop={
            archivedCount > 0 && (
              <div className="app-list-top">
                <Switch checked={showArchived} onChange={setShowArchived}>
                  Vis arkiverede ({archivedCount})
                </Switch>
              </div>
            )
          }
          list={
            <ul className="hv-list">
              {shown.map((customer) => (
                <ListRow
                  key={customer.id}
                  leading={<CustomerDisc customer={customer} />}
                  title={customer.name}
                  sub={customerSub(customer)}
                  selected={customer.id === chosen}
                  onSelect={() => choose(customer.id)}
                />
              ))}
            </ul>
          }
          detail={
            chosen === 'new' ? (
              <CustomerForm key="new" save={api.create} {...formProps} />
            ) : selected ? (
              <div className="app-detail">
                {selected.archived ? (
                  <>
                    <h3 className="title-2">{selected.name}</h3>
                    <p className="app-muted">
                      {selected.name} er arkiveret og kan ikke vælges i nye bestillinger.
                    </p>
                  </>
                ) : (
                  <CustomerForm
                    key={`${selected.id}-${selected.name}-${selected.invoiced}-${selected.tagColour}`}
                    customer={selected}
                    save={(input) => api.change(selected.id, input)}
                    {...formProps}
                  />
                )}
                {actionFailure && (
                  <FailureBanner offline={actionFailure === 'unavailable'}>
                    {failureText[actionFailure]}
                  </FailureBanner>
                )}
                <div className="app-detail-end">
                  <Button
                    aria-label={
                      selected.archived ? `Genskab ${selected.name}` : `Arkivér ${selected.name}`
                    }
                    onClick={() => setArchived(selected, !selected.archived)}
                  >
                    {selected.archived ? 'Genskab' : 'Arkivér'}
                  </Button>
                </div>
              </div>
            ) : null
          }
          hint="Vælg en kunde for at rette den."
          backLabel="Alle kunder"
          onBack={() => choose(null)}
        />
      )}
    </section>
  )
}

/**
 * Line 2 of the row: whether the customer is invoiced, whether an invoiced one can get a delivery
 * fee (US-PR-07), and archived when it is.
 */
function customerSub(customer: Customer): string {
  const fee = customer.deliveryFeeApplies ? ', med leveringsgebyr' : ''
  const invoicing = customer.invoiced ? `faktureres${fee}` : 'faktureres ikke'
  const text = customer.archived ? `Arkiveret, ${invoicing}` : invoicing
  return text.charAt(0).toUpperCase() + text.slice(1)
}

function byName(a: Customer, b: Customer) {
  return a.name.localeCompare(b.name, 'da')
}
