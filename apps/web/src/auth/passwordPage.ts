import type { Location } from 'react-router'
import { paths } from './startPage'

interface FromPage {
  from: string
}

/** Remembers the page «Skift adgangskode» is opened from. Opened from itself it keeps the first. */
export function openedFrom({ pathname, search, state }: Location): FromPage | null {
  if (pathname !== paths.changePassword) return { from: pathname + search }
  const from = cameFrom(state)
  return from ? { from } : null
}

/** The page to go back to, or null when the address was opened directly. */
export function cameFrom(state: unknown): string | null {
  const from = (state as Partial<FromPage> | null)?.from
  return typeof from === 'string' ? from : null
}
