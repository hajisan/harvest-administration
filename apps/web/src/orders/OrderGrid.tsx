import { Lock } from 'lucide-react'
import { dayInSentence, weekdayAndDateLabel } from '../weeks/dateText'
import { Icon } from '../ui/Icon'
import type { Day } from '../weeks/weeks'
import { CellLines } from './CellLines'
import { ContainersAndPrice, LeftMark, NoteButton, StatusMark } from './CropInfo'
import { DayBusy } from './DayBusy'
import { quantityText } from './orderText'
import { canOpen, cellLines, nameOf, type CropGroup, type MasterData } from './orderModel'
import type { OrderCrop, OrderDay, OrderLine } from './ordersApi'

interface Props {
  days: readonly OrderDay[]
  groups: readonly CropGroup[]
  /** The crops to harvest on each day, for both kitchens together (US-BE-02 AC3). */
  toHarvest: ReadonlyMap<string, number>
  ownCustomerId: string
  master: MasterData
  /** Today, so a date in another year is written with its year. */
  current: Day
  /** The cell whose panel is open. */
  chosen: { itemId: string; date: string } | null
  onOpen(crop: OrderCrop, date: string): void
  onNote(crop: OrderCrop): void
}

/**
 * The week grid on an iPad, as the kitchens know it from the spreadsheet (US-BE-01 AC1): the crops
 * that can be ordered as rows, grouped by category, and Monday to Saturday as columns. A day that is
 * over has a lock, and every day shows how busy it is (US-BE-02 AC3). A cell shows both kitchens'
 * lines and opens the panel for the kitchen's own.
 */
export function OrderGrid({
  days,
  groups,
  toHarvest,
  ownCustomerId,
  master,
  current,
  chosen,
  onOpen,
  onNote,
}: Props) {
  return (
    <table className="app-order-grid">
      <thead>
        <tr>
          <th scope="col" className="app-order-crop-head">
            Afgrøde
            <span className="hv-row-sub">Pris pr. kg</span>
          </th>
          {days.map((day) => (
            <th key={day.date} scope="col" className="app-order-day-head">
              <span className="app-order-day-title">
                {weekdayAndDateLabel(day.date)}
                {!day.open && <Icon icon={Lock} />}
              </span>
              <DayBusy toHarvest={toHarvest.get(day.date) ?? 0} />
            </th>
          ))}
        </tr>
      </thead>
      <tbody>
        {groups.map(({ category, crops }) => [
          <tr key={category.id} className="app-order-group">
            <th scope="colgroup" colSpan={days.length + 1}>
              {category.name}
            </th>
          </tr>,
          ...crops.map((crop) => {
            const name = nameOf(crop, master)
            return (
              <tr key={crop.itemId} data-orderable={crop.orderable}>
                <th scope="row" className="app-order-crop-cell">
                  <div className="app-order-crop">
                    <span className="app-order-crop-main">
                      <span className="app-order-crop-name">
                        <span className="app-order-crop-title">{name}</span>
                        <StatusMark crop={crop} />
                      </span>
                      <ContainersAndPrice crop={crop} master={master} />
                      <LeftMark crop={crop} master={master} />
                    </span>
                    <NoteButton crop={crop} master={master} onOpen={onNote} />
                  </div>
                </th>
                {days.map((day) => {
                  const { own, others } = cellLines(crop, day.date, ownCustomerId)
                  const lines = <CellLines own={own} others={others} master={master} />
                  const selected = chosen?.itemId === crop.itemId && chosen.date === day.date
                  return (
                    <td key={day.date} className="app-order-cell" data-open={day.open}>
                      {canOpen(crop, day, ownCustomerId) ? (
                        <button
                          type="button"
                          className="app-order-cell-btn"
                          aria-pressed={selected}
                          aria-label={cellName(name, day.date, own, others, master, current)}
                          onClick={() => onOpen(crop, day.date)}
                        >
                          {lines}
                        </button>
                      ) : (
                        <div className="app-order-cell-btn">{lines}</div>
                      )}
                    </td>
                  )
                })}
              </tr>
            )
          }),
        ])}
      </tbody>
    </table>
  )
}

/**
 * The whole cell in one sentence for screen readers: "Spinat, tor. 1. aug.: 2 × kasse, Restaurant
 * B 1 × kasse", or "..., bestil" when the kitchen has no lines there (US-BE-02 AC1).
 */
function cellName(
  crop: string,
  date: string,
  own: readonly OrderLine[],
  others: readonly OrderLine[],
  master: MasterData,
  current: Day,
): string {
  const ordered = own.map((line) => quantityText(line, master.containers))
  const theirs = others.map(
    (line) =>
      `${master.customers.get(line.customerId)?.name ?? '–'} ${quantityText(line, master.containers)}`,
  )
  return `${crop}, ${dayInSentence(date, current)}: ${[...(own.length > 0 ? ordered : ['bestil']), ...theirs].join(', ')}`
}
