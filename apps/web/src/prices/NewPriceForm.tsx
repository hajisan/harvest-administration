import { useId, useState, type FormEvent } from 'react'
import { FIRST_WEEK, LAST_WEEK, parseWeek } from '../weeks/weeks'
import { failureText, priceInvalidText } from './failureText'
import { parsePrice } from './priceText'
import type { CropPrice, CropPriceInput, PricesFailure, PricesResult } from './pricesApi'

/** The API's range for the year a price starts in. */
const FIRST_YEAR = 2000
const LAST_YEAR = 2100

type FormProblem = 'price-invalid' | 'year-invalid' | 'week-invalid'

const messages: Record<PricesFailure | FormProblem, string> = {
  ...failureText,
  'price-invalid': priceInvalidText,
  'year-invalid': `Året skal være et helt tal fra ${FIRST_YEAR} til ${LAST_YEAR}.`,
  'week-invalid': `Ugen skal være et helt tal fra ${FIRST_WEEK} til ${LAST_WEEK}.`,
}

interface Props {
  cropId: string
  /** The year filled in from the start. */
  initialYear: number
  save(input: CropPriceInput): Promise<PricesResult<CropPrice>>
  onSaved(price: CropPrice): void
  onSessionEnded(): void
}

/**
 * Sets a new default price for every customer from Monday of an ISO week (US-PR-01). Only shown
 * to administrators. The API ends the price before it and works out the dates.
 */
export function NewPriceForm({ cropId, initialYear, save, onSaved, onSessionEnded }: Props) {
  const idPrefix = useId()
  const [price, setPrice] = useState('')
  const [year, setYear] = useState(String(initialYear))
  const [week, setWeek] = useState('')
  const [failure, setFailure] = useState<PricesFailure | FormProblem | null>(null)
  const [submitting, setSubmitting] = useState(false)

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    const pricePerKg = parsePrice(price)
    if (pricePerKg === null) {
      setFailure('price-invalid')
      return
    }
    const fromYear = Number(year.trim())
    if (!/^\d{4}$/.test(year.trim()) || fromYear < FIRST_YEAR || fromYear > LAST_YEAR) {
      setFailure('year-invalid')
      return
    }
    const fromWeek = parseWeek(week)
    if (fromWeek === null) {
      setFailure('week-invalid')
      return
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save({ cropId, fromYear, fromWeek, pricePerKg })
    setSubmitting(false)
    if (result.ok) {
      setPrice('')
      setWeek('')
      onSaved(result.value)
    } else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  return (
    <form onSubmit={handleSubmit} className="form price-form" aria-label="Ny pris" noValidate>
      <h3>Ny pris for alle aftagere</h3>
      <div className="price-fields">
        <div className="field">
          <label htmlFor={`${idPrefix}-price`}>Pris pr. kg</label>
          <div className="input-with-unit">
            <input
              id={`${idPrefix}-price`}
              name="pricePerKg"
              type="text"
              inputMode="decimal"
              autoComplete="off"
              aria-invalid={failure === 'price-invalid'}
              value={price}
              onChange={(event) => setPrice(event.target.value)}
            />
            <span aria-hidden="true">kr.</span>
          </div>
        </div>
        <label className="field">
          <span>Fra uge</span>
          <input
            name="fromWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={failure === 'week-invalid' || failure === 'overlap'}
            value={week}
            onChange={(event) => setWeek(event.target.value)}
          />
        </label>
        <label className="field">
          <span>År</span>
          <input
            name="fromYear"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            aria-invalid={failure === 'year-invalid'}
            value={year}
            onChange={(event) => setYear(event.target.value)}
          />
        </label>
      </div>
      <small>
        Prisen gælder fra mandag i ugen, til næste pris begynder. Prisen før slutter dagen før.
        Ugenumre efter ISO 8601.
      </small>
      {failure && (
        <p role="alert" className="alert">
          {messages[failure]}
        </p>
      )}
      <div className="actions">
        <button type="submit" className="button button-primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem pris'}
        </button>
      </div>
    </form>
  )
}
