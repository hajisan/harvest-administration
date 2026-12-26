import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { FailureBanner } from '../ui/Banner'
import { AddButton } from '../ui/AddButton'
import { ListDetail } from '../ui/ListDetail'
import { ListRow } from '../ui/ListRow'
import { Loading } from '../ui/Loading'
import { PageHeader } from '../ui/PageHeader'
import { useToast } from '../ui/toastContext'
import { failureText } from '../users/failureText'
import { NewUserForm } from '../users/NewUserForm'
import { UserDetail } from '../users/UserDetail'
import { rolesText, userBadges } from '../users/userText'
import {
  usersApi as defaultUsersApi,
  type User,
  type UsersApi,
  type UsersFailure,
} from '../users/usersApi'

interface Props {
  /** Replaced in tests. */
  api?: UsersApi
  customersApi?: CustomersApi
}

/** What is shown in the detail panel: nothing, a new user, or the user with this id. */
type Chosen = null | 'new' | string

/**
 * Administration: create users, change their roles and deactivate them (US-AU-02), and link
 * kitchen users to the customer they order for (US-MD-02).
 */
export function UsersPage({ api = defaultUsersApi, customersApi = defaultCustomersApi }: Props) {
  const { user: me, sessionEnded } = useAuth()
  const showToast = useToast()
  const [users, setUsers] = useState<User[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<UsersFailure | null>(null)
  const [chosen, setChosen] = useState<Chosen>(null)
  const [customers, setCustomers] = useState<Customer[] | null>(null)

  useEffect(() => {
    let cancelled = false
    api.list().then((result) => {
      if (cancelled) return
      if (result.ok) setUsers(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  // Loaded on its own: the users are still shown if the customers cannot be fetched, only the
  // kitchen link cannot be chosen then.
  useEffect(() => {
    let cancelled = false
    customersApi.list(true).then((result) => {
      if (cancelled) return
      if (result.ok) setCustomers(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
    })
    return () => {
      cancelled = true
    }
  }, [customersApi, sessionEnded])

  function replace(changed: User, message: string) {
    setUsers((current) => current?.map((u) => (u.id === changed.id ? changed : u)) ?? null)
    showToast(message)
  }

  function add(user: User) {
    setUsers((current) => [...(current ?? []), user].sort(byNameThenEmail))
    setChosen(user.id)
    showToast(`${user.name} er oprettet`)
  }

  const selected = users?.find((user) => user.id === chosen)

  return (
    <section aria-labelledby="users-heading" className="app-settings-page">
      <PageHeader
        level={2}
        id="users-heading"
        title="Brugere"
        actions={
          // Only once the list is read, because the form opens next to it.
          users && <AddButton label="Ny bruger" onClick={() => setChosen('new')} />
        }
      />
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!users && !loadFailure && <Loading text="Henter brugerne …" />}

      {users && (
        <ListDetail
          listLabel="Brugere"
          list={
            <ul className="hv-list">
              {users.map((user) => {
                const [badge] = userBadges(user)
                return (
                  <ListRow
                    key={user.id}
                    title={user.name}
                    sub={badge ?? rolesText(user, customers)}
                    selected={user.id === chosen}
                    onSelect={() => setChosen(user.id)}
                  />
                )
              })}
            </ul>
          }
          detail={
            chosen === 'new' ? (
              <NewUserForm
                api={api}
                onCreated={add}
                onCancel={() => setChosen(null)}
                onSessionEnded={() => sessionEnded('session-ended')}
              />
            ) : selected ? (
              <UserDetail
                // A fresh panel per saved state, so the fields show what was saved.
                key={JSON.stringify(selected)}
                user={selected}
                isSelf={selected.id === me?.id}
                api={api}
                customers={customers}
                onChanged={replace}
                onSessionEnded={() => sessionEnded('session-ended')}
                onOwnRolesChanged={() => sessionEnded('own-roles-changed')}
              />
            ) : null
          }
          hint="Vælg en bruger for at rette roller, køkken eller adgangskode."
          backLabel="Alle brugere"
          onBack={() => setChosen(null)}
        />
      )}
    </section>
  )
}

function byNameThenEmail(a: User, b: User) {
  return a.name.localeCompare(b.name, 'da') || a.email.localeCompare(b.email, 'da')
}
