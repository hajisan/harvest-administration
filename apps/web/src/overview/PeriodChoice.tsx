import { ChevronLeft, ChevronRight } from 'lucide-react'
import { Field } from '../ui/Field'
import { IconButton } from '../ui/IconButton'
import { SegmentedControl, type Segment } from '../ui/SegmentedControl'
import type { Day } from '../weeks/weeks'
import { chosenPeriodError, periodNoun, periodText } from './overviewText'
import { includesDay, shiftPeriod, type PeriodKind } from './periods'
import type { PeriodChoiceState } from './usePeriodChoice'

const segments: readonly Segment<PeriodKind>[] = [
  { value: 'week', label: 'Uge' },
  { value: 'month', label: 'Måned' },
  { value: 'year', label: 'År' },
  { value: 'chosen', label: 'Periode' },
]

/**
 * The choice of period: «Uge», «Måned», «År» or «Periode», the arrows to the one before and after,
 * and «Fra» and «Til» for a chosen period. The period with today in it cannot move forward.
 */
export function PeriodChoice({
  choice,
  current,
  className = 'app-overview-bar',
}: {
  choice: PeriodChoiceState
  current: Day
  className?: string
}) {
  const { kind, shown, chosen } = choice
  const shownText = kind === 'chosen' ? null : periodText(shown, current)
  const isRunning = kind !== 'chosen' && includesDay(shown, current)
  return (
    <div className={className}>
      <SegmentedControl label="Periode" segments={segments} value={kind} onChange={choice.choose} />
      {kind !== 'chosen' && shownText && (
        <span className="hv-period" role="group" aria-label="Periode">
          <IconButton
            quiet
            icon={ChevronLeft}
            aria-label={`Vis forrige ${periodNoun[kind]}`}
            onClick={() => choice.setShown(shiftPeriod(shown, -1))}
          />
          <span className="hv-period-label" aria-live="polite">
            {shownText.title} {shownText.dates && <span>{shownText.dates}</span>}
          </span>
          <IconButton
            quiet
            icon={ChevronRight}
            aria-label={`Vis næste ${periodNoun[kind]}`}
            disabled={isRunning}
            onClick={() => choice.setShown(shiftPeriod(shown, 1))}
          />
        </span>
      )}
      {kind === 'chosen' && (
        <div className="app-overview-dates">
          <Field
            label="Fra"
            type="date"
            value={choice.chosenFrom}
            onChange={(event) => choice.setChosenFrom(event.target.value)}
            error={
              !chosen.ok && chosen.field === 'from' ? chosenPeriodError(chosen, current) : null
            }
          />
          <Field
            label="Til"
            type="date"
            value={choice.chosenTo}
            min={choice.chosenFrom || undefined}
            onChange={(event) => choice.setChosenTo(event.target.value)}
            error={!chosen.ok && chosen.field === 'to' ? chosenPeriodError(chosen, current) : null}
          />
        </div>
      )}
    </div>
  )
}
