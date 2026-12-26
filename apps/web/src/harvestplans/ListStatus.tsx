import { StatusBadge } from '../ui/StatusBadge'
import type { HarvestPlanItem } from './harvestPlansApi'
import { statusLook } from './planText'

/** Line 2 of a row: "I sæson" as grey text, and only what deviates as a badge (ListRow). */
export function ListStatus({ item }: { item: HarvestPlanItem }) {
  const look = statusLook[item.status]
  if (item.status === 'IN_SEASON') return <span className="hv-row-sub">{look.label}</span>
  return (
    <StatusBadge tone={look.tone} icon={look.icon}>
      {look.label}
    </StatusBadge>
  )
}
