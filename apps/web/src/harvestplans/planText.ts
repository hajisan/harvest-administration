import { CircleCheck, CirclePause, CircleX, Hourglass, Sprout } from 'lucide-react'
import type { Container } from '../containers/containersApi'
import type { Glyph } from '../ui/Icon'
import type { HarvestPlanItem, HarvestPlanItemStatus } from './harvestPlansApi'

interface StatusLook {
  /** As on the badge and in sentences: "Sidste gang". */
  label: string
  /** On the StatusPicker's tile, which keeps the word on one line: "Sidste". */
  tile: string
  tone: 'ok' | 'warn' | 'danger' | 'neutral'
  icon: Glyph
}

/** The five statuses as the style guide's StatusBadge shows them: always an icon and a word. */
export const statusLook: Record<HarvestPlanItemStatus, StatusLook> = {
  NEW: { label: 'Ny', tile: 'Ny', tone: 'ok', icon: Sprout },
  IN_SEASON: { label: 'I sæson', tile: 'I sæson', tone: 'ok', icon: CircleCheck },
  LAST_TIME: { label: 'Sidste gang', tile: 'Sidste', tone: 'warn', icon: Hourglass },
  PAUSE: { label: 'Pause', tile: 'Pause', tone: 'neutral', icon: CirclePause },
  FINISHED: { label: 'Slut', tile: 'Slut', tone: 'danger', icon: CircleX },
}

/** The statuses in the order of the StatusPicker's tiles. */
const statusOrder: HarvestPlanItemStatus[] = ['NEW', 'IN_SEASON', 'LAST_TIME', 'PAUSE', 'FINISHED']

/** The StatusPicker's five tiles. */
export const statusOptions = statusOrder.map((status) => ({ value: status, ...statusLook[status] }))

/**
 * Pause and Slut: nothing is harvested, so the list leaves the quantity out, because the badge
 * already says so (ListRow in the design system).
 */
export function harvestsNothing(status: HarvestPlanItemStatus): boolean {
  return status === 'PAUSE' || status === 'FINISHED'
}

/** A container's name inside a quantity or a sentence: "kasse", "5 L kondibøtte". */
export function containerInText(container: Pick<Container, 'name'>): string {
  return container.name.charAt(0).toLocaleLowerCase('da') + container.name.slice(1)
}

/** "3 × kasse", or "–" when the item has no quantity or its container is unknown. */
export function quantityLabel(
  item: Pick<HarvestPlanItem, 'containerCount' | 'containerId'>,
  containers: ReadonlyMap<string, Container>,
): string {
  const container = item.containerId ? containers.get(item.containerId) : undefined
  if (item.containerCount === undefined || !container) return '–'
  return `${item.containerCount} × ${containerInText(container)}`
}
