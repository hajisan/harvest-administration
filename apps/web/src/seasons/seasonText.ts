import { dateRangeLabel, yearsLabel } from '../weeks/dateText'
import { today, type Day } from '../weeks/weeks'
import type { Season } from './seasonsApi'

/** "Uge 49–12". */
export function weeksLabel(season: Pick<Season, 'fromWeek' | 'toWeek'>): string {
  return `Uge ${season.fromWeek}–${season.toWeek}`
}

/** "30. nov. – 28. mar. 2027": the dates the API worked out for the shown year. */
export function periodLabel(
  season: Pick<Season, 'startsOn' | 'endsOn'>,
  current: Day = today(),
): string {
  return dateRangeLabel(season.startsOn, season.endsOn, current)
}

/**
 * "Vinter 2026/27" for a season across the new year, so it is clear which winter is meant. A season
 * within one year keeps its name, because the year stands over the list.
 */
export function seasonTitle(
  season: Pick<Season, 'name' | 'startsOn' | 'endsOn' | 'spansNewYear'>,
): string {
  if (!season.spansNewYear) return season.name
  return `${season.name} ${yearsLabel(season.startsOn, season.endsOn)}`
}
