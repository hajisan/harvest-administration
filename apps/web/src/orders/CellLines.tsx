import { CustomerLetter } from '../ui/CustomerTag'
import { quantityText } from './orderText'
import type { MasterData } from './orderModel'
import type { OrderLine } from './ordersApi'

/**
 * The lines in a cell: the kitchen's own in bold, the other kitchens' muted with the customer's
 * letter (US-BE-01 AC1, AC11). Several lines stand under each other.
 */
export function CellLines({
  own,
  others,
  master,
}: {
  own: readonly OrderLine[]
  others: readonly OrderLine[]
  master: MasterData
}) {
  return (
    <span className="app-order-cell-lines">
      {own.map((line) => (
        <span key={line.id} className="app-order-own">
          {quantityText(line, master.containers)}
        </span>
      ))}
      {others.map((line) => (
        <span key={line.id} className="app-order-other">
          <CustomerLetter name={master.customers.get(line.customerId)?.name ?? '–'} />
          {quantityText(line, master.containers)}
        </span>
      ))}
    </span>
  )
}
