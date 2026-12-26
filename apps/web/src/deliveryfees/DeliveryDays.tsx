import { useState } from 'react'
import { FailureBanner } from '../ui/Banner'
import { Checkbox } from '../ui/Checkbox'
import { dayLabel, statementMonthLabel } from '../weeks/dateText'
import type { DeliveryFeeFailure, DeliveryFeesApi } from './deliveryFeesApi'
import { perDelivery } from './feeText'
import { amountLabel } from '../orders/orderText'

/** A day with weighings for the customer, as the monthly statement gives it. */
export interface DeliveryDayInput {
  day: string
  feeSet: boolean
  /** The amount valid on the day. Missing before the first amount. */
  amount?: number
}

interface Props {
  api: DeliveryFeesApi
  customerId: string
  year: number
  month: number
  days: readonly DeliveryDayInput[]
  /** After a tick or untick, so the statement is fetched again with its fee lines. */
  onChanged(): void
  onSessionEnded(): void
}

const failureText: Record<Exclude<DeliveryFeeFailure, 'session-ended'>, string> = {
  invalid: 'Leveringsgebyret er ikke ændret. Prøv igen.',
  'not-found': 'Kunden findes ikke længere. Vælg en anden kunde.',
  forbidden: 'Kun administratorer kan ændre leveringsgebyret på månedsopgørelsen.',
  unavailable: 'Leveringsgebyret er ikke ændret. Der er ingen forbindelse.',
  conflict:
    'Leveringsgebyret er ikke sat. Kunden kan ikke få leveringsgebyr, eller der er ikke sat et beløb for dagen.',
}

/**
 * «Leveringsdage» on the monthly statement (US-PR-07 AC3, AC4, the design board): every day of the
 * month with at least one weighing for the customer, each with a checkbox for the delivery fee,
 * ticked when the gardener set it in Vejning. Ticking a forgotten day puts the fee on the statement,
 * and unticking takes it off.
 */
export function DeliveryDays({
  api,
  customerId,
  year,
  month,
  days,
  onChanged,
  onSessionEnded,
}: Props) {
  const [pending, setPending] = useState<string | null>(null)
  const [failure, setFailure] = useState<Exclude<DeliveryFeeFailure, 'session-ended'> | null>(null)
  const amounts = new Set(days.flatMap((day) => (day.amount === undefined ? [] : [day.amount])))
  const oneAmount = amounts.size === 1 ? [...amounts][0] : undefined
  const current = { year, month, day: 1 }

  async function change(day: string, set: boolean) {
    setPending(day)
    setFailure(null)
    const result = await api.change(customerId, day, set)
    setPending(null)
    if (result.ok) onChanged()
    else if (result.reason === 'session-ended') onSessionEnded()
    else setFailure(result.reason)
  }

  function label(day: DeliveryDayInput): string {
    const date = dayLabel(day.day, current)
    if (day.amount === undefined) return `${date}, intet leveringsgebyr`
    if (oneAmount === undefined) return `${date}, leveret af gartner, ${amountLabel(day.amount)}`
    return `${date}, leveret af gartner`
  }

  return (
    <section className="app-delivery-days" aria-labelledby="statement-delivery-days">
      <h2 className="app-statement-side-title" id="statement-delivery-days">
        Leveringsdage
      </h2>
      {days.length === 0 ? (
        <p className="app-statement-side-hint">
          Ingen leveringer i {statementMonthLabel(year, month, false)}.
        </p>
      ) : (
        <>
          <p className="app-statement-side-hint">
            Sæt flueben, når gartneren har kørt varerne ud.
            {oneAmount !== undefined && ` Gebyret er ${perDelivery(oneAmount)}.`}
          </p>
          {failure && (
            <FailureBanner offline={failure === 'unavailable'}>
              {failureText[failure]}
            </FailureBanner>
          )}
          <div className="app-delivery-day-list">
            {days.map((day) => (
              <Checkbox
                key={day.day}
                checked={day.feeSet}
                disabled={pending !== null || day.amount === undefined}
                onChange={(set) => void change(day.day, set)}
              >
                {label(day)}
              </Checkbox>
            ))}
          </div>
        </>
      )}
    </section>
  )
}
