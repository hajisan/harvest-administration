import { CircleCheck, CirclePause, CircleX, Hourglass, Sprout } from 'lucide-react'
import type { Container } from '../containers/containersApi'
import type { Glyph } from '../ui/Icon'
import type { HarvestPlanItem, HarvestPlanItemStatus } from './harvestPlansApi'

interface StatusLook {
  /** As on the badge and in sentences: "Sidste gang". */
  label: string
  tone: 'ok' | 'warn' | 'danger' | 'neutral'
  icon: Glyph
}

/** The five statuses as the style guide's StatusBadge shows them: always an icon and a word. */
export const statusLook: Record<HarvestPlanItemStatus, StatusLook> = {
  NEW: { label: 'Ny', tone: 'ok', icon: Sprout },
  IN_SEASON: { label: 'I sæson', tone: 'ok', icon: CircleCheck },
  LAST_TIME: { label: 'Sidste gang', tone: 'warn', icon: Hourglass },
  PAUSE: { label: 'Pause', tone: 'neutral', icon: CirclePause },
  FINISHED: { label: 'Slut', tone: 'danger', icon: CircleX },
}

/**
 * Pause and Slut: nothing is harvested, so the list leaves the quantity out, because the badge
 * already says so (ListRow in the design system).
 */
export function harvestsNothing(status: HarvestPlanItemStatus): boolean {
  return status === 'PAUSE' || status === 'FINISHED'
}

/** "3 × kasse", or "–" when the item has no quantity or its container is unknown. */
export function quantityLabel(
  item: Pick<HarvestPlanItem, 'containerCount' | 'containerId'>,
  containers: ReadonlyMap<string, Container>,
): string {
  const container = item.containerId ? containers.get(item.containerId) : undefined
  if (item.containerCount === undefined || !container) return '–'
  const name = container.name.charAt(0).toLocaleLowerCase('da') + container.name.slice(1)
  return `${item.containerCount} × ${name}`
}
