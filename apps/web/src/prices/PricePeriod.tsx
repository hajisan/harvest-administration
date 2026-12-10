import { useId, useState, type FormEvent } from 'react'
import { failureText, priceInvalidText } from './failureText'
import { datesLabel, parsePrice, priceLabel, weeksLabel } from './priceText'
import type { CropPrice, PricesFailure, PricesResult } from './pricesApi'

interface Props {
  price: CropPrice
  /** Whether the price is valid today. */
  current: boolean
  /** Administrators can correct and delete. Everybody else only reads. */
  canEdit: boolean
  changePrice(pricePerKg: number): Promise<PricesResult<CropPrice>>
  remove(): Promise<PricesResult<null>>
  onChanged(message: string): void
  onSessionEnded(): void
}

type Mode = 'view' | 'edit' | 'confirm-delete'

/** One period of a crop's default price, with correct and delete for administrators. */
export function PricePeriod({
  price,
  current,
  canEdit,
  changePrice,
  remove,
  onChanged,
  onSessionEnded,
}: Props) {
  const fieldId = useId()
  const [mode, setMode] = useState<Mode>('view')
  const [text, setText] = useState('')
  const [failure, setFailure] = useState<PricesFailure | 'price-invalid' | null>(null)
  const [busy, setBusy] = useState(false)
  const weeks = weeksLabel(price)

  function handle<T>(result: PricesResult<T>, message: string) {
    if (result.ok) {
      setMode('view')
      onChanged(message)
    } else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  async function handleSave(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const pricePerKg = parsePrice(text)
    if (pricePerKg === null) {
      setFailure('price-invalid')
      return
    }
    setBusy(true)
    setFailure(null)
    const result = await changePrice(pricePerKg)
    setBusy(false)
    handle(result, `Prisen er rettet til ${priceLabel(pricePerKg)}.`)
  }

  async function handleDelete() {
    setBusy(true)
    setFailure(null)
    const result = await remove()
    setBusy(false)
    handle(result, `Prisen ${weeks.toLowerCase()} er slettet.`)
  }

  return (
    <li className={current ? 'price-period price-period-current' : 'price-period'}>
      <span className="price-period-summary">
        <strong>{priceLabel(price.pricePerKg)}</strong>
        <span>{weeks}</span>
        <small>{datesLabel(price)}</small>
        {current && (
          <span className="tags">
            <span className="tag">Gælder i dag</span>
          </span>
        )}
      </span>
      {canEdit && mode === 'view' && (
        <span className="actions">
          <button
            type="button"
            className="button"
            aria-label={`Ret prisen ${weeks.toLowerCase()}`}
            onClick={() => {
              setFailure(null)
              setText(String(price.pricePerKg).replace('.', ','))
              setMode('edit')
            }}
          >
            Ret
          </button>
          <button
            type="button"
            className="button"
            aria-label={`Slet prisen ${weeks.toLowerCase()}`}
            onClick={() => {
              setFailure(null)
              setMode('confirm-delete')
            }}
          >
            Slet
          </button>
        </span>
      )}
      {canEdit && mode === 'edit' && (
        <form
          className="name-form"
          onSubmit={handleSave}
          aria-label={`Ret prisen ${weeks.toLowerCase()}`}
        >
          <div className="field">
            <label htmlFor={fieldId}>Pris pr. kg</label>
            <div className="input-with-unit">
              <input
                id={fieldId}
                name="pricePerKg"
                type="text"
                inputMode="decimal"
                autoComplete="off"
                aria-invalid={failure === 'price-invalid'}
                value={text}
                onChange={(event) => setText(event.target.value)}
              />
              <span aria-hidden="true">kr.</span>
            </div>
          </div>
          <span className="actions">
            <button type="submit" className="button button-primary" disabled={busy}>
              Gem
            </button>
            <button type="button" className="button" onClick={() => setMode('view')}>
              Annuller
            </button>
          </span>
        </form>
      )}
      {canEdit && mode === 'confirm-delete' && (
        <span className="actions" role="group" aria-label={`Slet prisen ${weeks.toLowerCase()}?`}>
          <button
            type="button"
            className="button button-danger"
            disabled={busy}
            onClick={handleDelete}
          >
            Ja, slet
          </button>
          <button type="button" className="button" onClick={() => setMode('view')}>
            Annuller
          </button>
        </span>
      )}
      {failure && (
        <p role="alert" className="alert">
          {failure === 'price-invalid' ? priceInvalidText : failureText[failure]}
        </p>
      )}
    </li>
  )
}
