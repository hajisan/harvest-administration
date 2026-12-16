import { Pencil, Trash2 } from 'lucide-react'
import { useState, type FormEvent } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import type { Day } from '../weeks/weeks'
import { failureText, priceInvalidText } from './failureText'
import { datesLabel, parsePrice, priceInput, priceLabel, weeksLabel } from './priceText'
import type { CropPrice, PricesFailure, PricesResult } from './pricesApi'

interface Props {
  price: CropPrice
  /** The crop inside a sentence, for the confirmations: "spinat". */
  cropName: string
  /** The customer of a customer price (US-PR-03), named in buttons and confirmations. */
  customerName?: string
  /** Today, so the dates only carry a year that is not the current one. */
  current: Day
  /** Whether the price is valid today. */
  validToday: boolean
  /** Administrators can correct and delete. Everybody else only reads. */
  canEdit: boolean
  changePrice(pricePerKg: number): Promise<PricesResult<CropPrice>>
  remove(): Promise<PricesResult<null>>
  onChanged(message: string): void
  onSessionEnded(): void
}

type Mode = 'view' | 'edit' | 'confirm-delete'

/**
 * One period of a crop's price for every customer, or of one customer's own price, with correct and
 * delete for administrators.
 */
export function PricePeriod({
  price,
  cropName,
  customerName,
  current,
  validToday,
  canEdit,
  changePrice,
  remove,
  onChanged,
  onSessionEnded,
}: Props) {
  const [mode, setMode] = useState<Mode>('view')
  const [text, setText] = useState('')
  const [failure, setFailure] = useState<PricesFailure | 'price-invalid' | null>(null)
  const [busy, setBusy] = useState(false)
  const weeks = weeksLabel(price)
  const weeksOnly = weeks.charAt(0).toLowerCase() + weeks.slice(1)
  // "for Restaurant B fra uge 20" for a customer price, so its buttons differ from the shared one's.
  const weeksInSentence = customerName ? `for ${customerName} ${weeksOnly}` : weeksOnly
  const subject = customerName ? `${cropName} til ${customerName}` : cropName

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
    handle(result, `Prisen for ${subject} ${weeksOnly} er rettet til ${priceLabel(pricePerKg)}`)
  }

  async function handleDelete() {
    setBusy(true)
    setFailure(null)
    const result = await remove()
    setBusy(false)
    handle(result, `Prisen for ${subject} ${weeksOnly} er slettet`)
  }

  function changeMode(next: Mode) {
    setFailure(null)
    setMode(next)
  }

  return (
    <li className="app-period">
      <div className="app-period-row">
        <span className="app-period-text">
          <b className="figure">{priceLabel(price.pricePerKg)}</b>
          <span>{weeks}</span>
          <span className="app-muted">{datesLabel(price, current)}</span>
          {validToday && <span className="app-muted">Gælder i dag</span>}
        </span>
        {canEdit && mode === 'view' && (
          <span className="app-actions">
            <Button
              icon={Pencil}
              aria-label={`Ret prisen ${weeksInSentence}`}
              onClick={() => {
                setText(priceInput(price.pricePerKg))
                changeMode('edit')
              }}
            >
              Ret
            </Button>
            <Button
              variant="danger"
              icon={Trash2}
              aria-label={`Slet prisen ${weeksInSentence}`}
              onClick={() => changeMode('confirm-delete')}
            >
              Slet
            </Button>
          </span>
        )}
      </div>
      {canEdit && mode === 'edit' && (
        <form
          className="app-form app-inline-form"
          onSubmit={handleSave}
          aria-label={`Ret prisen ${weeksInSentence}`}
          noValidate
        >
          <Field
            label="Pris pr. kg"
            unit="kr."
            name="pricePerKg"
            type="text"
            inputMode="decimal"
            autoComplete="off"
            error={failure === 'price-invalid' ? priceInvalidText : null}
            value={text}
            onChange={(event) => setText(event.target.value)}
          />
          {failure && failure !== 'price-invalid' && (
            <FailureBanner offline={failure === 'unavailable'}>
              {failureText[failure]}
            </FailureBanner>
          )}
          <span className="app-actions">
            <Button type="submit" variant="primary" disabled={busy}>
              Gem pris
            </Button>
            <Button onClick={() => changeMode('view')}>Annuller</Button>
          </span>
        </form>
      )}
      {canEdit && mode === 'confirm-delete' && (
        <div className="app-confirm" role="group" aria-label={`Slet prisen ${weeksInSentence}`}>
          <p>Prisen {weeksInSentence} bliver slettet.</p>
          {failure && (
            <FailureBanner offline={failure === 'unavailable'}>
              {failure === 'price-invalid' ? priceInvalidText : failureText[failure]}
            </FailureBanner>
          )}
          <span className="app-actions">
            <Button variant="danger" icon={Trash2} disabled={busy} onClick={handleDelete}>
              Slet prisen
            </Button>
            <Button onClick={() => changeMode('view')}>Behold prisen</Button>
          </span>
        </div>
      )}
    </li>
  )
}
