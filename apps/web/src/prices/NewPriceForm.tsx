import { useState, type FormEvent, type ReactNode } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { FIRST_WEEK, LAST_WEEK, parseWeek } from '../weeks/weeks'
import { lastWeekYear } from './customerPriceText'
import { failureText, priceInvalidText } from './failureText'
import { parsePrice } from './priceText'
import type { PricesFailure, PricesResult } from './pricesApi'

/** The API's range for the year a price starts in. */
const FIRST_YEAR = 2000
const LAST_YEAR = 2100

type FormProblem = 'price-invalid' | 'year-invalid' | 'week-invalid' | 'last-week-invalid'

const problemText: Record<FormProblem, string> = {
  'price-invalid': priceInvalidText,
  'year-invalid': `Året skal være et helt tal fra ${FIRST_YEAR} til ${LAST_YEAR}.`,
  'week-invalid': `Ugen skal være et helt tal fra ${FIRST_WEEK} til ${LAST_WEEK}.`,
  'last-week-invalid': `Skriv til-ugen som et helt tal fra ${FIRST_WEEK} til ${LAST_WEEK}, eller lad feltet stå tomt.`,
}

/** A new price period as typed: from an ISO week, and for a customer price optionally to one. */
export interface NewPeriod {
  fromYear: number
  fromWeek: number
  toYear?: number
  toWeek?: number
  pricePerKg: number
}

interface Props<T> {
  /** The form's name for screen readers, e.g. «Ny pris». */
  label: string
  title: string
  /** What the price does, under the fields. */
  help: ReactNode
  /** The year filled in from the start. */
  initialYear: number
  /** Shows «Til uge», for a customer price that ends in a week of its own (US-PR-03). */
  withLastWeek?: boolean
  /** The text for a 409, when it differs from the price for every customer. */
  overlapText?: string
  save(period: NewPeriod): Promise<PricesResult<T>>
  onSaved(price: T): void
  onSessionEnded(): void
}

/**
 * Sets a new price from Monday of an ISO week: the price for every customer (US-PR-01) or one
 * customer's own price (US-PR-03). Only shown to administrators. The API ends the price before it
 * and works out the dates.
 */
export function NewPriceForm<T>({
  label,
  title,
  help,
  initialYear,
  withLastWeek = false,
  overlapText,
  save,
  onSaved,
  onSessionEnded,
}: Props<T>) {
  const [price, setPrice] = useState('')
  const [year, setYear] = useState(String(initialYear))
  const [week, setWeek] = useState('')
  const [lastWeek, setLastWeek] = useState('')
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
    const period: NewPeriod = { fromYear, fromWeek, pricePerKg }
    if (withLastWeek && lastWeek.trim() !== '') {
      const toWeek = parseWeek(lastWeek)
      if (toWeek === null) {
        setFailure('last-week-invalid')
        return
      }
      period.toWeek = toWeek
      period.toYear = lastWeekYear(fromYear, fromWeek, toWeek)
    }
    setSubmitting(true)
    setFailure(null)
    const result = await save(period)
    setSubmitting(false)
    if (result.ok) {
      setPrice('')
      setWeek('')
      setLastWeek('')
      onSaved(result.value)
    } else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  const errorFor = (problem: FormProblem) => (failure === problem ? problemText[problem] : null)
  const serverFailure = failure && !(failure in problemText) ? (failure as PricesFailure) : null

  return (
    <form onSubmit={handleSubmit} className="app-form app-card" aria-label={label} noValidate>
      <h3 className="title-3">{title}</h3>
      <div className="app-field-row">
        <Field
          label="Pris pr. kg"
          unit="kr."
          name="pricePerKg"
          type="text"
          inputMode="decimal"
          autoComplete="off"
          error={errorFor('price-invalid')}
          value={price}
          onChange={(event) => setPrice(event.target.value)}
        />
        <Field
          label="Fra uge"
          name="fromWeek"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          error={errorFor('week-invalid')}
          aria-invalid={failure === 'week-invalid' || failure === 'overlap' ? true : undefined}
          value={week}
          onChange={(event) => setWeek(event.target.value)}
        />
        <Field
          label="År"
          name="fromYear"
          type="text"
          inputMode="numeric"
          pattern="[0-9]*"
          autoComplete="off"
          error={errorFor('year-invalid')}
          value={year}
          onChange={(event) => setYear(event.target.value)}
        />
        {withLastWeek && (
          <Field
            label="Til uge"
            name="toWeek"
            type="text"
            inputMode="numeric"
            pattern="[0-9]*"
            autoComplete="off"
            error={errorFor('last-week-invalid')}
            value={lastWeek}
            onChange={(event) => setLastWeek(event.target.value)}
          />
        )}
      </div>
      <p className="app-muted">{help}</p>
      {serverFailure && (
        <FailureBanner offline={serverFailure === 'unavailable'}>
          {serverFailure === 'overlap' && overlapText ? overlapText : failureText[serverFailure]}
        </FailureBanner>
      )}
      <span className="app-actions">
        <Button type="submit" variant="primary" disabled={submitting}>
          {submitting ? 'Gemmer …' : 'Gem pris'}
        </Button>
      </span>
    </form>
  )
}
