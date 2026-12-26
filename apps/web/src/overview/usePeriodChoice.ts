import { useMemo, useState } from 'react'
import { isoDay, parseIsoDay, type Day } from '../weeks/weeks'
import {
  chosenPeriod,
  periodContaining,
  type ChosenPeriod,
  type Period,
  type PeriodKind,
} from './periods'

/** The period chosen on Overblik and Høstopgørelse, and what the choice needs to be drawn. */
export interface PeriodChoiceState {
  kind: PeriodKind
  choose: (kind: PeriodKind) => void
  shown: Period
  setShown: (period: Period) => void
  chosenFrom: string
  setChosenFrom: (day: string) => void
  chosenTo: string
  setChosenTo: (day: string) => void
  chosen: ChosenPeriod
  /** The period to show, or null while «Fra» and «Til» do not make one. */
  period: Period | null
  /** Its first and last day as ISO dates, or null. */
  from: string | null
  to: string | null
}

/**
 * A week, a month, a year or any first and last day (US-OV-01). The week, month or year starts as
 * the one with today in it. A chosen period starts from the first of this month to today.
 */
export function usePeriodChoice(current: Day, initialKind: PeriodKind): PeriodChoiceState {
  const startKind = initialKind === 'chosen' ? 'month' : initialKind
  const [kind, setKind] = useState<PeriodKind>(initialKind)
  const [shown, setShown] = useState<Period>(() => periodContaining(startKind, current))
  const [chosenFrom, setChosenFrom] = useState(() => isoDay({ ...current, day: 1 }))
  const [chosenTo, setChosenTo] = useState(() => isoDay(current))

  const chosen = useMemo(
    () => chosenPeriod(dayOrNull(chosenFrom), dayOrNull(chosenTo)),
    [chosenFrom, chosenTo],
  )
  const period: Period | null = kind === 'chosen' ? (chosen.ok ? chosen.period : null) : shown

  function choose(next: PeriodKind) {
    setKind(next)
    if (next !== 'chosen') setShown(periodContaining(next, current))
  }

  return {
    kind,
    choose,
    shown,
    setShown,
    chosenFrom,
    setChosenFrom,
    chosenTo,
    setChosenTo,
    chosen,
    period,
    from: period ? isoDay(period.from) : null,
    to: period ? isoDay(period.to) : null,
  }
}

/** A day typed in a date field, which is empty while the user has not chosen one. */
function dayOrNull(text: string): Day | null {
  return /^\d{4}-\d{2}-\d{2}$/.test(text) ? parseIsoDay(text) : null
}
