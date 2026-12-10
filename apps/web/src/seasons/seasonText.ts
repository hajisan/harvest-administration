import type { Season } from './seasonsApi'

const dateFormat = new Intl.DateTimeFormat('da-DK', {
  day: 'numeric',
  month: 'short',
  year: 'numeric',
})

/** "Uge 49–12". */
export function weeksLabel(season: Pick<Season, 'fromWeek' | 'toWeek'>): string {
  return `Uge ${season.fromWeek}–${season.toWeek}`
}

/** "30. nov. 2026 – 28. mar. 2027": the dates the API worked out for the shown year. */
export function periodLabel(season: Pick<Season, 'startsOn' | 'endsOn'>): string {
  return `${formatDate(season.startsOn)} – ${formatDate(season.endsOn)}`
}

/** An ISO date as a local date, so the time zone cannot move it to the day before. */
export function formatDate(isoDate: string): string {
  const [year, month, day] = isoDate.split('-').map(Number)
  return dateFormat.format(new Date(year, month - 1, day))
}
