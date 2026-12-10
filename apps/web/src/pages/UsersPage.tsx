import { useEffect, useState } from 'react'
import { useAuth } from '../auth/AuthContext'
import {
  customersApi as defaultCustomersApi,
  type Customer,
  type CustomersApi,
} from '../customers/customersApi'
import { failureText } from '../users/failureText'
import { NewUserForm } from '../users/NewUserForm'
import { UserCard } from '../users/UserCard'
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

/**
 * Administration: create users, change their roles and deactivate them (US-AU-02), and link
 * kitchen users to the customer they order for (US-MD-02).
 */
export function UsersPage({ api = defaultUsersApi, customersApi = defaultCustomersApi }: Props) {
  const { user: me, sessionEnded } = useAuth()
  const [users, setUsers] = useState<User[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<UsersFailure | null>(null)
  const [creating, setCreating] = useState(false)
  const [created, setCreated] = useState<string | null>(null)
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

  function replace(changed: User) {
    setUsers((current) => current?.map((u) => (u.id === changed.id ? changed : u)) ?? null)
  }

  function add(user: User) {
    setUsers((current) => [...(current ?? []), user].sort(byNameThenEmail))
    setCreating(false)
    setCreated(user.name)
  }

  return (
    <section aria-labelledby="users-heading">
      <div className="section-heading">
        <h2 id="users-heading">Brugere</h2>
        {!creating && (
          <button
            type="button"
            className="button button-primary"
            onClick={() => {
              setCreated(null)
              setCreating(true)
            }}
          >
            Ny bruger
          </button>
        )}
      </div>

      {created && (
        <p role="status" className="notice">
          {created} er oprettet og kan logge ind med den midlertidige adgangskode.
        </p>
      )}

      {creating && (
        <NewUserForm
          api={api}
          onCreated={add}
          onCancel={() => setCreating(false)}
          onSessionEnded={() => sessionEnded('session-ended')}
        />
      )}

      {loadFailure && (
        <p role="alert" className="alert">
          {failureText[loadFailure]}
        </p>
      )}
      {!users && !loadFailure && <p className="loading">Indlæser …</p>}

      {users && (
        <ul className="user-list">
          {users.map((user) => (
            <UserCard
              key={user.id}
              user={user}
              isSelf={user.id === me?.id}
              api={api}
              customers={customers}
              onChanged={replace}
              onSessionEnded={() => sessionEnded('session-ended')}
              onOwnRolesChanged={() => sessionEnded('own-roles-changed')}
            />
          ))}
        </ul>
      )}
    </section>
  )
}

function byNameThenEmail(a: User, b: User) {
  return a.name.localeCompare(b.name, 'da') || a.email.localeCompare(b.email, 'da')
}
