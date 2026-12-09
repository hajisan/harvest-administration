import { useState, type FormEvent } from 'react'
import type { CropsFailure, CropsResult } from './cropsApi'

/** Matches the API's limit for category and plant family names. */
const MAX_NAME_LENGTH = 40

interface Named {
  id: string
  name: string
}

interface Props<T extends Named> {
  /** E.g. "Kategorier". */
  title: string
  /** E.g. "kategori", used in "Ny kategori" and "Omdøb …". */
  singular: string
  items: T[]
  failureText: Record<CropsFailure, string>
  create(name: string): Promise<CropsResult<T>>
  rename(id: string, name: string): Promise<CropsResult<T>>
  onChanged(items: T[]): void
  onSessionEnded(): void
}

/** A list of names that can be added to and renamed in place: categories and plant families. */
export function NameList<T extends Named>({
  title,
  singular,
  items,
  failureText,
  create,
  rename,
  onChanged,
  onSessionEnded,
}: Props<T>) {
  const [editing, setEditing] = useState<string | null>(null)
  const [saved, setSaved] = useState<string | null>(null)
  const headingId = `${singular}-heading`

  function store(item: T) {
    onChanged(
      [...items.filter((i) => i.id !== item.id), item].sort((a, b) =>
        a.name.localeCompare(b.name, 'da', { sensitivity: 'base' }),
      ),
    )
    setEditing(null)
    setSaved(item.name)
  }

  const common = { failureText, onSaved: store, onSessionEnded }

  return (
    <section aria-labelledby={headingId} className="panel">
      <h3 id={headingId}>{title}</h3>
      {saved && (
        <p role="status" className="notice">
          {saved} er gemt.
        </p>
      )}
      <NameForm
        label={`Ny ${singular}`}
        submitLabel="Tilføj"
        save={create}
        clearOnSave
        {...common}
      />
      {items.length === 0 && <p>Der er ingen endnu.</p>}
      <ul className="name-list">
        {items.map((item) =>
          editing === item.id ? (
            <li key={item.id}>
              <NameForm
                label={`Omdøb ${item.name}`}
                submitLabel="Gem"
                initial={item.name}
                save={(name) => rename(item.id, name)}
                onCancel={() => setEditing(null)}
                {...common}
              />
            </li>
          ) : (
            <li key={item.id} className="name-row" aria-label={item.name}>
              <span>{item.name}</span>
              <button
                type="button"
                className="button"
                aria-label={`Omdøb ${item.name}`}
                onClick={() => {
                  setSaved(null)
                  setEditing(item.id)
                }}
              >
                Omdøb
              </button>
            </li>
          ),
        )}
      </ul>
    </section>
  )
}

interface FormProps<T extends Named> {
  label: string
  submitLabel: string
  initial?: string
  clearOnSave?: boolean
  failureText: Record<CropsFailure, string>
  save(name: string): Promise<CropsResult<T>>
  onSaved(item: T): void
  onCancel?(): void
  onSessionEnded(): void
}

function NameForm<T extends Named>({
  label,
  submitLabel,
  initial = '',
  clearOnSave = false,
  failureText,
  save,
  onSaved,
  onCancel,
  onSessionEnded,
}: FormProps<T>) {
  const [name, setName] = useState(initial)
  const [failure, setFailure] = useState<CropsFailure | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    if (!name.trim()) {
      setFailure('invalid')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save(name.trim())
    setSubmitting(false)
    if (result.ok) {
      if (clearOnSave) setName('')
      onSaved(result.value)
    } else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  return (
    <form onSubmit={handleSubmit} className="name-form" aria-label={label} noValidate>
      <label className="field">
        <span>Navn</span>
        <input
          name="name"
          autoComplete="off"
          required
          maxLength={MAX_NAME_LENGTH}
          aria-invalid={failure === 'invalid' || failure === 'name-taken'}
          value={name}
          onChange={(event) => setName(event.target.value)}
        />
      </label>
      <div className="actions">
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : submitLabel}
        </button>
        {onCancel && (
          <button type="button" className="button" onClick={onCancel}>
            Annuller
          </button>
        )}
      </div>
      {failure && (
        <p role="alert" className="alert">
          {failureText[failure]}
        </p>
      )}
    </form>
  )
}
