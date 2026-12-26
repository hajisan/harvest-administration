import { createContext, useContext } from 'react'

/** How long what closes stays to move out: `--duration-exit` in the design system. */
export const EXIT_MS = 150

/** Whether what `Presence` shows is on its way out. */
export const LeavingContext = createContext(false)

export function useLeaving(): boolean {
  return useContext(LeavingContext)
}

/**
 * Whether things may move. Not when the user has asked for less motion, and not where that cannot be
 * asked: then what closes is gone at once.
 */
export function motionAllowed(): boolean {
  if (!window.matchMedia) return false
  return !window.matchMedia('(prefers-reduced-motion: reduce)').matches
}
