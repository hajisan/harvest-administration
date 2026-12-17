import { useEffect, useState, type FormEvent } from 'react'
import type { CommonFailure } from '../api/attempt'
import { useAuth } from '../auth/AuthContext'
import { todayIso } from '../prices/priceText'
import { FailureBanner } from '../ui/Banner'
import { Button } from '../ui/Button'
import { Field } from '../ui/Field'
import { Loading } from '../ui/Loading'
import { useToast } from '../ui/toastContext'
import { dateLabel } from '../weeks/dateText'
import { parseIsoDay } from '../weeks/weeks'
import {
  deliveryFeesApi as defaultApi,
  type DeliveryFeeRate,
  type DeliveryFeesApi,
} from './deliveryFeesApi'
import { parseFeeAmount, perDelivery, rateLabel, rateOn } from './feeText'

interface Props {
  /** Replaced in tests. */
  api?: DeliveryFeesApi
  /** Today as an ISO date. Replaced in tests. */
  today?: string
}

type Failure = Exclude<CommonFailure, 'session-ended'>

const failureText: Record<Failure, string> = {
  invalid: 'Leveringsgebyret er ikke gemt. Skriv et beløb på 0 kr. eller mere og en dato.',
  'not-found': 'Gården findes ikke længere. Log ind igen.',
  forbidden: 'Kun administratorer kan se og rette leveringsgebyret.',
  unavailable: 'Der er ingen forbindelse til serveren. Prøv igen.',
}

/**
 * The delivery fee's amount in the organisation settings (US-PR-07 AC1): the amount valid today,
 * every amount with the date it starts, and a form to set an amount from a date. Deliveries from
 * the date use it, also those whose fee was set before, and earlier deliveries keep the old one.
 */
export function DeliveryFeeSettings({ api = defaultApi, today }: Props) {
  const { sessionEnded } = useAuth()
  const showToast = useToast()
  const day = today ?? todayIso()
  const currentDay = parseIsoDay(day)
  const [rates, setRates] = useState<DeliveryFeeRate[] | null>(null)
  const [loadFailure, setLoadFailure] = useState<Failure | null>(null)
  const [amount, setAmount] = useState('')
  const [validFrom, setValidFrom] = useState(day)
  const [fieldError, setFieldError] = useState<'amount' | 'date' | null>(null)
  const [saveFailure, setSaveFailure] = useState<Failure | null>(null)
  const [saving, setSaving] = useState(false)

  useEffect(() => {
    let cancelled = false
    void api.rates().then((result) => {
      if (cancelled) return
      if (result.ok) setRates(result.value)
      else if (result.reason === 'session-ended') sessionEnded('session-ended')
      else setLoadFailure(result.reason)
    })
    return () => {
      cancelled = true
    }
  }, [api, sessionEnded])

  async function handleSubmit(event: FormEvent) {
    event.preventDefault()
    const parsed = parseFeeAmount(amount)
    if (parsed === null) {
      setFieldError('amount')
      return
    }
    if (!validFrom) {
      setFieldError('date')
      return
    }
    setFieldError(null)
    setSaving(true)
    setSaveFailure(null)
    const result = await api.setRate(validFrom, parsed)
    setSaving(false)
    if (result.ok) {
      setRates(result.value)
      setAmount('')
      showToast(
        `Leveringsgebyret er gemt: ${perDelivery(parsed)} fra ${dateLabel(validFrom, currentDay)}`,
      )
    } else if (result.reason === 'session-ended') sessionEnded('session-ended')
    else setSaveFailure(result.reason)
  }

  const current = rates ? rateOn(rates, day) : undefined

  return (
    <form
      onSubmit={handleSubmit}
      className="app-form app-card app-settings-form"
      aria-label="Leveringsgebyr"
      noValidate
    >
      <h3 className="title-2">Leveringsgebyr</h3>
      {loadFailure && (
        <FailureBanner offline={loadFailure === 'unavailable'}>
          {failureText[loadFailure]}
        </FailureBanner>
      )}
      {!loadFailure && !rates && <Loading text="Henter leveringsgebyret …" rows={1} />}
      {rates && (
        <>
          <p className="app-form-hint">
            {current
              ? `Gebyret er ${perDelivery(current.amount)}.`
              : 'Der er ikke sat et leveringsgebyr. Gartneren kan først notere en levering, når der er et beløb.'}
          </p>
          {rates.length > 0 && (
            <ul className="app-fee-rates" aria-label="Beløb fra dato">
              {rates.map((rate) => (
                <li key={rate.validFrom}>{rateLabel(rate, currentDay)}</li>
              ))}
            </ul>
          )}
          <div className="app-field-row">
            <Field
              label="Beløb"
              name="amount"
              unit="kr."
              inputMode="decimal"
              autoComplete="off"
              error={fieldError === 'amount' ? 'Skriv beløbet pr. levering, fx 75,50.' : null}
              value={amount}
              onChange={(event) => setAmount(event.target.value)}
            />
            <Field
              label="Gælder fra"
              name="validFrom"
              type="date"
              error={fieldError === 'date' ? 'Vælg den første leveringsdag, beløbet gælder.' : null}
              value={validFrom}
              onChange={(event) => setValidFrom(event.target.value)}
            />
          </div>
          <p className="app-form-hint">
            Leveringer fra datoen bruger beløbet. Tidligere leveringer beholder det gamle.
          </p>
          {saveFailure && (
            <FailureBanner offline={saveFailure === 'unavailable'}>
              {failureText[saveFailure]}
            </FailureBanner>
          )}
          <span className="app-actions">
            <Button type="submit" variant="primary" disabled={saving}>
              {saving ? 'Gemmer …' : 'Gem leveringsgebyr'}
            </Button>
          </span>
        </>
      )}
    </form>
  )
}
