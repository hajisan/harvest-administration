import { useSyncExternalStore } from 'react'

/** Below this width the tabs move from the top bar to the bottom navigation (layout in the design system). */
const PHONE_QUERY = '(max-width: 899px)'

function subscribe(onChange: () => void) {
  if (!window.matchMedia) return () => {}
  const query = window.matchMedia(PHONE_QUERY)
  query.addEventListener('change', onChange)
  return () => query.removeEventListener('change', onChange)
}

function isPhone() {
  return window.matchMedia?.(PHONE_QUERY).matches ?? false
}

/**
 * Whether the screen is phone-sized. Only one navigation is rendered, so screen readers and tests
 * never meet the same tabs twice.
 */
export function useIsPhone(): boolean {
  return useSyncExternalStore(subscribe, isPhone)
}
