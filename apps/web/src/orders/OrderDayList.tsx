import { Lock } from 'lucide-react'
import { Button } from '../ui/Button'
import { CustomerLetter } from '../ui/CustomerTag'
import { Icon } from '../ui/Icon'
import { ListGroup, ListRow } from '../ui/ListRow'
import { dayLabel, weekdayLabel } from '../weeks/dateText'
import { parseIsoDay, type Day } from '../weeks/weeks'
import { CellLines } from './CellLines'
import { ContainersAndPrice, LeftMark, NoteButton, StatusMark } from './CropInfo'
import { DayBusy } from './DayBusy'
import { toHarvestSentence } from './orderText'
import { canOpen, cellLines, isBusy, nameOf, type CropGroup, type MasterData } from './orderModel'
import type { OrderCrop, OrderDay } from './ordersApi'
import type { Customer } from '../customers/customersApi'

interface Props {
  days: readonly OrderDay[]
  day: OrderDay
  /** Today, so a date in another year is written with its year. */
  current: Day
  groups: readonly CropGroup[]
  /** The crops to harvest on each day, for both kitchens together (US-BE-02 AC3). */
  toHarvest: ReadonlyMap<string, number>
  others: readonly Customer[]
  ownCustomerId: string
  master: MasterData
  onDay(date: string): void
  onOpen(crop: OrderCrop, date: string): void
  onNote(crop: OrderCrop): void
}

/**
 * The order page on a phone: one day at a time with the same information as a column of the week
 * grid (US-BE-01 AC13). The days are cards at the top with how busy each day is (US-BE-02 AC3), and
 * every crop on the plan is a row grouped by category, with "Bestil" or "Ret".
 */
export function OrderDayList({
  days,
  day,
  current,
  groups,
  toHarvest,
  others,
  ownCustomerId,
  master,
  onDay,
  onOpen,
  onNote,
}: Props) {
  return (
    <>
      <div className="app-order-days" role="group" aria-label="Dag">
        {days.map((candidate) => {
          const count = toHarvest.get(candidate.date) ?? 0
          return (
            <button
              key={candidate.date}
              type="button"
              className="app-order-day"
              aria-pressed={candidate.date === day.date}
              aria-label={`${dayLabel(candidate.date, current)}, ${toHarvestSentence(count, isBusy(count))}`}
              onClick={() => onDay(candidate.date)}
            >
              <span className="app-order-day-name">
                {weekdayLabel(candidate.date)}
                {!candidate.open && <Icon icon={Lock} />}
              </span>
              <span className="app-order-day-number">{parseIsoDay(candidate.date).day}</span>
              <DayBusy toHarvest={count} short />
            </button>
          )
        })}
      </div>
      <div className="app-order-day-head-row">
        <h2>{dayLabel(day.date, current)}</h2>
        {others.map((customer) => (
          <span key={customer.id} className="app-order-legend-item">
            <CustomerLetter customer={customer} />
            <span aria-hidden="true">{customer.name}</span>
          </span>
        ))}
      </div>
      <ul className="hv-list app-order-day-list">
        {groups.map(({ category, crops }) => [
          <ListGroup key={category.id} label={category.name} count={crops.length} />,
          ...crops.map((crop) => {
            const { own, others: otherLines } = cellLines(crop, day.date, ownCustomerId)
            return (
              <ListRow
                key={crop.itemId}
                title={nameOf(crop, master)}
                sub={
                  <span className="app-order-row-sub">
                    <ContainersAndPrice crop={crop} master={master} withPrice={false} />
                    <StatusMark crop={crop} />
                    <LeftMark crop={crop} master={master} />
                  </span>
                }
                end={
                  <span className="app-order-row-end">
                    <NoteButton crop={crop} master={master} onOpen={onNote} />
                    <CellLines own={own} others={otherLines} master={master} />
                    {canOpen(crop, day, ownCustomerId) && (
                      <Button
                        aria-label={`${own.length > 0 ? 'Ret' : 'Bestil'} ${nameOf(crop, master)}`}
                        onClick={() => onOpen(crop, day.date)}
                      >
                        {own.length > 0 ? 'Ret' : 'Bestil'}
                      </Button>
                    )}
                  </span>
                }
              />
            )
          }),
        ])}
      </ul>
    </>
  )
}
